/** Hands the viewer a file to save, through a temporary link. Text is saved as JSON. */
export function saveFile(name: string, content: string | Blob): void {
  const blob =
    typeof content === 'string' ? new Blob([content], { type: 'application/json' }) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Later, not now: some browsers start the download after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
