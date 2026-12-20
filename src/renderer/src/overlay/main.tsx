import { createRoot } from 'react-dom/client'
import { Overlay } from './Overlay'
import { api } from '../api'
import { closeMic, primeMic, recorderHooks } from './recorder'
import './overlay.css'

// warm mic (see recorder.ts Mic): opened on a first tap, closed when notes start (they open the mic with their own settings)
api.on('cmd', (m: any) => (m.cmd === 'prime' ? primeMic(m.deviceId) : m.cmd === 'notes' && m.on && closeMic()))
recorderHooks.onset = (liveAt, preMs, warm) => api.send('overlay:onset', liveAt, preMs, warm)

createRoot(document.getElementById('root')!).render(<Overlay />)
