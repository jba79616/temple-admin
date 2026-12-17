import { ApiError } from './client'

/**
 * 上傳大檔：XMLHttpRequest 直接 PUT 檔案本身（不是 multipart），才拿得到上傳進度（fetch 的上傳進度各瀏覽器還不一致）。
 * 後端邊收邊寫進磁碟，2 GB 的檔也不會整個放進記憶體。
 */
export function putFile<T>(url: string, file: Blob, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total) }
    xhr.onload = () => {
      let body: unknown = undefined
      try { body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined } catch { /* 非 JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as T)
        return
      }
      if (xhr.status === 401) window.dispatchEvent(new Event('temple:unauthorized'))
      const message = (body as { message?: string } | undefined)?.message ?? `HTTP ${xhr.status}`
      reject(new ApiError(xhr.status, message))
    }
    xhr.onerror = () => reject(new ApiError(0, '連線中斷，上傳沒有完成，請再傳一次'))
    xhr.onabort = () => reject(new ApiError(0, '已取消上傳'))
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(file)
  })
}
