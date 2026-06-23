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

// 선적 첨부 다운로드 URL — 파일서버 다운로드는 serviceType 무관(pathToken 기준)이라 동일 패턴 재사용
export const getShipmentFileDownloadUrl = getBomFileDownloadUrl

// 파일서버 익명 업로드 공통. serviceType으로 파일 분류를 구분한다.
const uploadFileByAnonymous = async (file: File, serviceType: string): Promise<BomUploadResponse> => {
  const form = new FormData()
  form.append('serviceType', serviceType)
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

// BOM 발주 첨부 업로드 (serviceType='bom') — 기존 호출자(BomOrder/PurchaseOrderHistory/Partner) 유지
export const uploadBomFile = (file: File): Promise<BomUploadResponse> =>
  uploadFileByAnonymous(file, 'bom')

// 선적 진행 첨부(AWB/Invoice) 업로드 (serviceType='bom_shipment')
export const uploadShipmentFile = (file: File): Promise<BomUploadResponse> =>
  uploadFileByAnonymous(file, 'bom_shipment')

// PCB A/S 케이스 참고파일/사진 업로드 (serviceType='pcb_as_case')
export const uploadAsCaseFile = (file: File): Promise<BomUploadResponse> =>
  uploadFileByAnonymous(file, 'pcb_as_case')
