import { Document, Font, Page, pdf, StyleSheet, Text, View } from '@react-pdf/renderer';
import { tokens } from '../../theme/tokens';
import type { PdfBar, PdfBlock, PdfContent, PdfFigure, PdfSection } from './pdfContent';

export interface PdfFonts {
  sans400: string;
  sans700: string;
  serif600: string;
  sans400Ext: string;
  sans700Ext: string;
  serif600Ext: string;
}

// Arrows exist only in DM Sans, so figures with them are never set in Fraunces.
// Each font file holds one range of letters: names such as "Łukasz" need the second.
const SANS = ['DM Sans', 'DM Sans Ext'];
const SERIF = ['Fraunces', 'Fraunces Ext'];
/** Half the height of the tallest bar, in points. */
const BAR = 54;

const styles = StyleSheet.create({
  page: {
    backgroundColor: tokens.bg,
    color: tokens.ink,
    fontFamily: SANS,
    fontSize: 9,
    paddingTop: 36,
    paddingBottom: 48,
    paddingHorizontal: 36,
  },
  title: { fontFamily: SERIF, fontWeight: 600, fontSize: 22 },
  preview: { color: tokens.warningText, fontWeight: 700, marginTop: 4 },
  section: {
    marginTop: 12,
    padding: 12,
    backgroundColor: tokens.surface,
    borderWidth: 1,
    borderColor: tokens.borderCard,
    borderRadius: 8,
  },
  heading: { fontFamily: SERIF, fontWeight: 600, fontSize: 13, marginBottom: 6 },
  // A line height is worked out from the size set beside it, not the page's.
  text: { marginBottom: 6, fontSize: 9, lineHeight: 1.4 },
  help: { color: tokens.muted },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  figure: {
    flexGrow: 1,
    flexBasis: '22%',
    padding: 8,
    backgroundColor: tokens.bg,
    borderRadius: 6,
    borderTopWidth: 2,
  },
  label: { fontWeight: 700, color: tokens.ink2 },
  value: { fontFamily: SERIF, fontWeight: 600, fontSize: 15, marginTop: 3 },
  note: { color: tokens.muted, fontSize: 8, marginTop: 3, lineHeight: 1.35 },
  table: { marginBottom: 8 },
  row: {
    flexDirection: 'row',
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: tokens.borderCard,
  },
  cell: { flex: 1, paddingRight: 4 },
  cellRight: { flex: 1, paddingRight: 4, textAlign: 'right' },
  // The month's note is a sentence: it gets the room.
  cellNote: { flex: 3, paddingLeft: 8, color: tokens.muted, fontSize: 8 },
  head: { color: tokens.muted, fontWeight: 700 },
  dot: { width: 6, height: 6, borderRadius: 2, marginRight: 4, marginTop: 2 },
  name: { flex: 2, flexDirection: 'row', paddingRight: 4 },
  bars: { flexDirection: 'row', marginBottom: 8 },
  barColumn: { flex: 1, alignItems: 'center' },
  barValue: { fontSize: 7, fontWeight: 700, marginVertical: 2 },
  barLabel: { fontSize: 7, color: tokens.muted, marginTop: 3 },
  bar: { width: 18, borderRadius: 2, borderWidth: 1 },
  watermark: {
    position: 'absolute',
    top: 330,
    left: 0,
    right: 0,
    textAlign: 'center',
    fontFamily: SERIF,
    fontWeight: 600,
    fontSize: 130,
    color: tokens.primary,
    opacity: 0.1,
    transform: 'rotate(-35deg)',
  },
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 36,
    right: 36,
    textAlign: 'right',
    color: tokens.muted,
    fontSize: 8,
  },
});

function Figure({ figure }: { figure: PdfFigure }) {
  return (
    <View
      style={[styles.figure, { borderTopColor: figure.color ?? tokens.borderCard }]}
      wrap={false}
    >
      <Text style={styles.label}>{figure.label}</Text>
      {figure.value !== undefined && <Text style={styles.value}>{figure.value}</Text>}
      {figure.notes.map((note) => (
        <Text key={note} style={styles.note}>
          {note}
        </Text>
      ))}
    </View>
  );
}

function Table({ head, rows }: Extract<PdfBlock, { kind: 'table' }>) {
  const cell = (i: number) => {
    if (head[i] === 'Note') return styles.cellNote;
    return i === 0 ? styles.cell : styles.cellRight;
  };
  const line = (cells: string[], color?: string) =>
    cells.map((text, i) =>
      i === 0 ? (
        <View key={i} style={head.includes('Note') ? styles.cell : styles.name}>
          {color !== undefined && <View style={[styles.dot, { backgroundColor: color }]} />}
          <Text>{text}</Text>
        </View>
      ) : (
        <Text key={i} style={cell(i)}>
          {text}
        </Text>
      ),
    );
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.head]} wrap={false}>
        {line(head)}
      </View>
      {rows.map((row, i) => (
        // Two accounts or categories may share a name.
        <View key={i} style={styles.row} wrap={false}>
          {line(row.cells, row.color)}
        </View>
      ))}
    </View>
  );
}

/** Teal above the line, orange below it; a projected month is dashed (spec §5.12). */
function Bars({ bars }: { bars: PdfBar[] }) {
  const below = bars.some((bar) => bar.size < 0);
  const look = (bar: PdfBar) => {
    const color = bar.size < 0 ? tokens.expense : tokens.income;
    return [
      styles.bar,
      {
        height: Math.round((Math.abs(bar.size) * BAR) / 100),
        borderColor: color,
        backgroundColor: bar.projected ? tokens.primarySoft : color,
        borderStyle: bar.projected ? ('dashed' as const) : ('solid' as const),
      },
    ];
  };
  return (
    <View style={styles.bars} wrap={false}>
      {bars.map((bar, i) => (
        <View key={i} style={styles.barColumn}>
          <View style={{ height: BAR + 14, justifyContent: 'flex-end', alignItems: 'center' }}>
            {bar.size >= 0 && (
              <>
                <Text style={styles.barValue}>{bar.value}</Text>
                <View style={look(bar)} />
              </>
            )}
          </View>
          {below && (
            <View style={{ height: BAR + 14, alignItems: 'center' }}>
              {bar.size < 0 && (
                <>
                  <View style={look(bar)} />
                  <Text style={styles.barValue}>{bar.value}</Text>
                </>
              )}
            </View>
          )}
          <Text style={styles.barLabel}>{bar.label}</Text>
        </View>
      ))}
    </View>
  );
}

function Block({ block }: { block: PdfBlock }) {
  switch (block.kind) {
    case 'text':
      return (
        <Text style={block.help ? [styles.text, styles.help] : styles.text}>{block.text}</Text>
      );
    case 'figures':
      return (
        <View style={styles.figures}>
          {block.items.map((figure) => (
            <Figure key={figure.label} figure={figure} />
          ))}
        </View>
      );
    case 'table':
      return <Table {...block} />;
    case 'bars':
      return <Bars bars={block.bars} />;
  }
}

/** More rows than this and a section may run over onto the next page. */
const ROWS_ON_ONE_PAGE = 10;

function Section({ section }: { section: PdfSection }) {
  const rows = section.blocks.reduce((n, b) => n + (b.kind === 'table' ? b.rows.length : 0), 0);
  return (
    // A short section moves to the next page whole.
    <View style={styles.section} wrap={rows > ROWS_ON_ONE_PAGE}>
      <Text style={styles.heading} minPresenceAhead={80}>
        {section.title}
      </Text>
      {section.blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </View>
  );
}

function ReviewDocument({ content }: { content: PdfContent }) {
  return (
    <Document title={content.title} author="Within Means">
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.title}>{content.title}</Text>
        {content.previewText !== null && <Text style={styles.preview}>{content.previewText}</Text>}
        {content.sections.map((section) => (
          <Section key={section.key} section={section} />
        ))}
        {content.watermark !== null && (
          <Text style={styles.watermark} fixed>
            {content.watermark}
          </Text>
        )}
        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) => `Within Means · ${pageNumber} of ${totalPages}`}
        />
      </Page>
    </Document>
  );
}

let registered = false;

function register(fonts: PdfFonts) {
  if (registered) return;
  registered = true;
  const sans = (family: string, regular: string, bold: string) =>
    Font.register({
      family,
      fonts: [
        { src: regular, fontWeight: 400 },
        { src: bold, fontWeight: 700 },
      ],
    });
  sans('DM Sans', fonts.sans400, fonts.sans700);
  sans('DM Sans Ext', fonts.sans400Ext, fonts.sans700Ext);
  Font.register({ family: 'Fraunces', src: fonts.serif600, fontWeight: 600 });
  Font.register({ family: 'Fraunces Ext', src: fonts.serif600Ext, fontWeight: 600 });
  // Words stay whole: no hyphen in the middle of a name or an amount.
  Font.registerHyphenationCallback((word) => [word]);
}

/** The PDF's bytes. */
export function renderReviewPdf(content: PdfContent, fonts: PdfFonts): Promise<Blob> {
  register(fonts);
  return pdf(<ReviewDocument content={content} />).toBlob();
}
