import { V86 } from 'v86'
import wasmUrl from 'v86/build/v86.wasm?url'
import './kfs.css'

const screen = document.getElementById('screen')
if (!screen) throw new Error('#screen element not found')

// The kernel and BIOS images are written to public/kfs by `npm run kfs`.
const emulator = new V86({
  wasm_path: wasmUrl,
  memory_size: 32 * 1024 * 1024,
  vga_memory_size: 2 * 1024 * 1024,
  screen_container: screen,
  bios: { url: '/kfs/seabios.bin' },
  vga_bios: { url: '/kfs/vgabios.bin' },
  cdrom: { url: '/kfs/kfs.iso' },
  autostart: true,
})

emulator.add_listener('emulator-ready', () => {
  screen.focus()
})

// The page is only the emulator: a click anywhere gives it the keyboard back.
document.addEventListener('mousedown', () => {
  screen.focus()
})
