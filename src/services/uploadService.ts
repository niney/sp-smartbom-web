const FILE_SERVER_URL = import.meta.env.VITE_FILE_SERVER_URL

export interface BomUploadResponse {
  result: boolean
  data: BomUploadFileInfo[]
}

export interface BomUploadFileInfo {
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
}

export const getBomFileDownloadUrl = (pathToken: string): string => {
  return `${FILE_SERVER_URL}/api/host/${encodeURIComponent(pathToken)}`
}

export const uploadBomFile = async (file: File): Promise<BomUploadResponse> => {
  const form = new FormData()
  form.append('serviceType', 'bom')
  form.append('files', file, file.name)

  const response = await fetch(`${FILE_SERVER_URL}/api/uploadFileByAnonymous`, {
    method: 'POST',
    body: form
  })

  if (!response.ok) {
    throw new Error(`업로드 실패: ${response.statusText}`)
  }

  return response.json()
}
