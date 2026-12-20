import { createRoot } from 'react-dom/client'
import { Overlay } from './Overlay'
import { api } from '../api'
import { closeIdleMic, primeMic, recorderHooks } from './recorder'
import './overlay.css'

// warm mic (see recorder.ts Mic): opened on a first tap; never kept during notes (they open the mic with their own settings)
let notes = false
api.on('cmd', (m: any) => {
  if (m.cmd === 'prime' && !notes) primeMic(m.deviceId)
  if (m.cmd === 'notes') (notes = !!m.on) && closeIdleMic() // a dictation in progress keeps its mic
})
recorderHooks.keepWarm = () => !notes
recorderHooks.onset = (liveAt, preMs, warm) => api.send('overlay:onset', liveAt, preMs, warm)

createRoot(document.getElementById('root')!).render(<Overlay />)
