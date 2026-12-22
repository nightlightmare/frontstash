// The CSV export most apps start with (docs/design/promo.md Q10), shown verbatim on the CSV page.
export const naiveCSV = (rows: string[][]): string => rows.map((r) => r.join(',')).join('\n')
