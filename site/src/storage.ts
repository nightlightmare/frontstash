// The storage page: the interactive demo (site/src/storage/) and the code snippet.
import { showSnippet } from './layout'
import snippet from './snippets/storage.ts?raw'
import { mountStorageDemo } from './storage/demo'

showSnippet(snippet)
mountStorageDemo()
