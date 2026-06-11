export interface PriceSummary {
  sellPrice: number
  vatPrice: number
  sendCost: number
  totalPrice: number
}

export interface PcbCartDetail {
  ctId: number
  itId: string
  itName: string
  ctTime: string
  ctQty: number
  ctStatus: string
  ctSendCost: number
  itScType: number
  itBasic: string
  itPrice: number
  caId: string
  // PCB 스펙
  file: string
  length: string
  width: string
  layers: string
  qty: string
  pcbThickness: string
  material: string
  panel: string
  minTraceSpacing: string
  minHole: string
  solderMask: string
  silkscreen: string
  surfaceFinish: string
  viaProcess: string
  copperWeights: string
  kindpcb: string
  goldfingers: string
  finishedCopperAdvance: string
  menu: string
  status: string
  it24: string
  diffDesign: string
  impedence: string
  etest: string
  halfHole: string
  stiffener: string
  tape3m: string
  framework: string
  stencilSide: string
  stThickness: string
  fiducial: string
  electrop: string
  eta: string
  metalCore: string
  edgerail: string
  placeOfOrigin: string
  size: string
  cutting: string
  mqty: string
  orderCategory: string
  // 상품 담당자
  itCompanyName: string
  itMemberName: string
  itMemberTel: string
  itMemberMail: string
  writeDate: string
  // 주문자
  name: string
  email: string
  phone: string
  mb1: string
  mb2: string
  // 가격 합계
  priceSummary: PriceSummary | null
}

export interface SpecRow {
  label: string
  key?: keyof PcbCartDetail
  composite?: (d: PcbCartDetail) => string
  showWhen?: (d: PcbCartDetail) => boolean
  colspan?: number
}

// PHP estimate_form_ca10.php 순서 그대로 — 값이 truthy인 행만 표시
export const SPEC_ROWS: SpecRow[] = [
  { label: 'PCB구분',
    composite: (d) => d.menu + (d.orderCategory ? `(${d.orderCategory})` : ''),
    showWhen: (d) => !!d.menu },
  { label: 'PCB선택',     key: 'material' },
  { label: 'PCB재료',     key: 'kindpcb' },
  { label: '메탈코어위치', key: 'metalCore' },
  { label: 'PCB크기',
    composite: (d) => `${d.width} X ${d.length}`,
    showWhen: (d) => !!(d.width && d.length) },
  { label: 'PCB층수',     key: 'layers' },
  { label: 'PCB두께',     key: 'pcbThickness' },
  { label: 'PCB색상',     key: 'solderMask' },
  { label: '실크색상',    key: 'silkscreen' },
  { label: '표면처리',    key: 'surfaceFinish' },
  { label: '동박두께',    key: 'copperWeights' },
  { label: '내부동박두께', key: 'finishedCopperAdvance' },
  { label: '최소트랙공간', key: 'minTraceSpacing' },
  { label: '최소홀크기',  key: 'minHole' },
  { label: '골드핑거',    key: 'goldfingers' },
  { label: '파일 개수',   key: 'diffDesign' },
  { label: 'Via가공',     key: 'viaProcess' },
  { label: '임피던스제어', key: 'impedence' },
  { label: 'E-TEST',      key: 'etest' },
  { label: '패널',        key: 'panel' },
  { label: '반홀가공',    key: 'halfHole' },
  { label: '보광판',      key: 'stiffener' },
  { label: '3M Tape',     key: 'tape3m' },
  { label: '프레임제작',  key: 'framework' },
  { label: '스텐실제작',  key: 'stencilSide' },
  { label: '스텐실두께',  key: 'stThickness' },
  { label: '스텐실크기',  key: 'size' },
  { label: '기준점표시',  key: 'fiducial' },
  { label: '전해연마',    key: 'electrop' },
  { label: '자삽바',      key: 'edgerail' },
  { label: '원산지',      key: 'placeOfOrigin' },
  { label: '커팅',        key: 'cutting' },
  { label: '요청사항',    key: 'itBasic', colspan: 4 },
]

export const rowValue = (row: SpecRow, d: PcbCartDetail): string => {
  if (row.composite) return row.composite(d)
  if (row.key) return String(d[row.key] ?? '')
  return ''
}

export const isRowVisible = (row: SpecRow, d: PcbCartDetail): boolean => {
  if (row.showWhen) return row.showWhen(d)
  if (row.key) {
    const v = d[row.key]
    return v != null && v !== ''
  }
  return false
}

// 회사명 fallback (PHP estimate_header.php:275-278)
export const resolveCompanyName = (d: PcbCartDetail): string => {
  if (d.itCompanyName) return d.itCompanyName
  if (d.mb1 === '기업' && d.mb2) return d.mb2
  return ''
}

// 파일명 basename
export const resolveFileName = (file: string | undefined): string => {
  if (!file) return ''
  const parts = file.split('/')
  return parts[parts.length - 1] || file
}
