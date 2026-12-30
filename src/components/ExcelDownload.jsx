import { useState } from 'react'
import { Download } from 'lucide-react'

export default function ExcelDownload({ createReport, disabled, title }) {
  const [preparing, setPreparing] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download() {
    setPreparing(true)
    setFailed(false)
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser')
      const { data, options, fileName } = createReport()
      await writeExcelFile(data, options).toFile(fileName)
    } catch {
      setFailed(true)
    } finally {
      setPreparing(false)
    }
  }

  return (
    <>
      <button type="button" className="button secondary" disabled={disabled || preparing} onClick={download} title={title}>
        <Download size={17} aria-hidden="true" /> {preparing ? 'Preparing…' : 'Download Excel'}
      </button>
      {failed && <p role="alert" className="problem">Could not create the Excel report. Please try again.</p>}
    </>
  )
}
