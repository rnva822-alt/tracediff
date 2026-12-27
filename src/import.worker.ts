import { readHar } from './har'

self.onmessage = async ({ data }: MessageEvent<[File, File]>) => {
  const captures = []
  for (const file of data) {
    try {
      captures.push(await readHar(file))
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unable to read this recording.'
      self.postMessage({ error: (captures.length ? 'Comparison' : 'Baseline') + ' — ' + reason })
      return
    }
  }
  self.postMessage({ captures })
}
