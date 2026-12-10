/**
 * Text with **bold** markers, as the page's sentences are written. Everything else is plain text, so
 * a flight number or an airport name from the data can never be read as markup.
 */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text
        .split('**')
        .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>))}
    </>
  )
}
/** The same sentence without the bold markers. */
export function plain(text: string): string {
  return text.replace(/\*\*/g, '')
}
/** Marks a value as bold in a sentence for `Rich`. */
export function B(text: string): string {
  return '**' + text + '**'
}
