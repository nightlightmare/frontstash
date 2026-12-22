// The download page: the interactive demo (site/src/download/) and the code snippet.
import { mountDownloadDemo } from './download/demo'
import { showSnippet } from './layout'
import snippet from './snippets/download.ts?raw'

showSnippet(snippet)
mountDownloadDemo()
