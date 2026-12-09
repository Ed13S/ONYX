// Attachments live in IndexedDB so any file type / size works without hitting localStorage limits.
const DB = 'onyx-files'
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
export async function putFile(id: string, blob: Blob) {
  const db = await open()
  await new Promise<void>((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = () => res(); t.onerror = () => rej(t.error) })
}
export async function getFile(id: string): Promise<Blob | undefined> {
  const db = await open()
  return new Promise((res, rej) => { const r = db.transaction('files').objectStore('files').get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
}
export async function delFile(id: string) {
  const db = await open()
  await new Promise<void>(res => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').delete(id); t.oncomplete = () => res() })
}
export const fmtSize = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
