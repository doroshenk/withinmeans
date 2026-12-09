/** Spec §6.14 (b): a faded, dashed preview of the figures to come. */
export function EmptyPreview({
  tiles,
  plain = false,
}: {
  tiles: { label: string; value: string; note?: string }[];
  /** For a page with no other landmarks: not one itself. */
  plain?: boolean;
}) {
  const Box = plain ? 'div' : 'section';
  return (
    <Box aria-label={plain ? undefined : 'What you’ll see here'}>
      <h2 className="preview-title">What you’ll see here</h2>
      <div className="empty-preview">
        {tiles.map((tile) => (
          <div key={tile.label} className="tile">
            <p className="tile-label">{tile.label}</p>
            <p className="tile-value">{tile.value}</p>
            {tile.note !== undefined && <p className="tile-note">{tile.note}</p>}
          </div>
        ))}
      </div>
    </Box>
  );
}
