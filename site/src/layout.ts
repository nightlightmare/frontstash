// Shared behaviour of every page: the install line's copy button and the "Use it in code" block.
import { copyToClipboard } from 'frontstash/download'

const button = document.querySelector<HTMLButtonElement>('#copy-install')
const status = document.querySelector<HTMLElement>('#copy-status')
button?.addEventListener('click', async () => {
  const ok = await copyToClipboard('npm i frontstash')
  if (status) status.textContent = (ok ? button.dataset.copied : button.dataset.failed) ?? ''
})

/** Shows the page's snippet (a typechecked file in site/src/snippets/) in the code block. */
export function showSnippet(code: string): void {
  const target = document.querySelector('#snippet')
  if (target) target.textContent = code.trimEnd()
}
