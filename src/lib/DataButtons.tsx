import { useRef } from 'react'

type Props = {
  filename: string
  exportData: () => unknown
  /** Validates and saves imported data; returns false if the data is invalid. */
  importData: (data: unknown) => boolean
}

/** Export/import buttons for a page's saved results, as a JSON file. */
const DataButtons: React.FC<Props> = ({ filename, exportData, importData }) => {
  const fileRef = useRef<HTMLInputElement>(null)
  const importFile = async (file: File) => {
    let data: unknown
    try {
      data = JSON.parse(await file.text())
    } catch {
      data = null
    }
    if (!confirm('Replace all saved results with the imported file?')) return
    if (!importData(data)) alert('Invalid file.')
  }
  return (
    <p>
      <button
        onClick={() => {
          const blob = new Blob([JSON.stringify(exportData())], { type: 'application/json' })
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = filename
          a.click()
          URL.revokeObjectURL(a.href)
        }}
      >
        Export
      </button>{' '}
      <button onClick={() => fileRef.current?.click()}>Import</button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void importFile(file)
        }}
      />
    </p>
  )
}

export default DataButtons
