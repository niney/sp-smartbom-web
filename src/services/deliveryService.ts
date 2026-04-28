import moment from 'moment'

export const deliveryToDays = (value: string | null): number => {
  if (!value) return Infinity
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    return Math.max(0, moment(value).diff(moment(), 'days'))
  }
  const match = value.match(/(\d+)\s*(일|주|개월|달|월)/)
  if (!match) return Infinity
  const num = parseInt(match[1]!)
  const unit = match[2]
  if (unit === '일') return num
  if (unit === '주') return num * 7
  return num * 30
}
