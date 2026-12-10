import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as domain from '../../packages/domain/src/index';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEB_SRC = join(ROOT, 'packages/web/src');

/** Inputs that take no free text: the browser bounds them, or they take a number. */
const NOT_TEXT_TYPES = new Set(['checkbox', 'radio', 'date', 'hidden', 'number', 'range']);
const NUMERIC_INPUT_MODES = new Set(['decimal', 'numeric']);
const TEXT_TAGS = new Set(['input', 'textarea', 'Field']);

/** A number typed with the phone's number pad, not free text. */
function isNumeric(inputMode: ts.JsxAttributeValue | undefined): boolean {
  return (
    inputMode !== undefined &&
    ts.isStringLiteral(inputMode) &&
    NUMERIC_INPUT_MODES.has(inputMode.text)
  );
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.tsx') && !entry.name.includes('.test.') ? [path] : [];
  });
}

function attribute(element: ts.JsxAttributes, name: string): ts.JsxAttribute | undefined {
  return element.properties.find(
    (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name,
  );
}

/** Each free-text input in the web app, with what its `maxLength` is set to. */
function textInputs(): { where: string; maxLength: string | undefined }[] {
  return sources(WEB_SRC).flatMap((file) => {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const found: { where: string; maxLength: string | undefined }[] = [];
    const visit = (node: ts.Node): void => {
      if (
        (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        TEXT_TAGS.has(node.tagName.getText())
      ) {
        const type = attribute(node.attributes, 'type')?.initializer;
        const isText =
          !(type !== undefined && ts.isStringLiteral(type) && NOT_TEXT_TYPES.has(type.text)) &&
          !isNumeric(attribute(node.attributes, 'inputMode')?.initializer) &&
          // A wrapper such as Field passes its caller's maxLength on; the caller is checked.
          !node.attributes.properties.some(ts.isJsxSpreadAttribute);
        if (isText) {
          const value = attribute(node.attributes, 'maxLength')?.initializer;
          const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          found.push({
            where: `${relative(ROOT, file).replaceAll('\\', '/')}:${line}`,
            maxLength:
              value !== undefined && ts.isJsxExpression(value)
                ? value.expression?.getText()
                : value?.getText(),
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
  });
}

describe('H-04: the web forms show the same text limits as the API', () => {
  const inputs = textInputs();

  it('finds the text inputs', () => {
    expect(inputs.length).toBeGreaterThan(20);
  });

  it('H-04: every free-text input has a maxLength from a domain limit', () => {
    const limits = domain as unknown as Record<string, unknown>;
    const wrong = inputs
      .filter(
        ({ maxLength }) =>
          maxLength === undefined ||
          !/^[A-Z_]*MAX[A-Z_]*LENGTH$/.test(maxLength) ||
          typeof limits[maxLength] !== 'number',
      )
      .map(({ where, maxLength }) => `${where} maxLength=${maxLength ?? '(none)'}`);
    expect(wrong).toEqual([]);
  });
});
