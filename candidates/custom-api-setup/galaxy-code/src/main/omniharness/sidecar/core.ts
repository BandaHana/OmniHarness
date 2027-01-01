import { app } from 'electron'
import { SidecarLifecycle } from './lifecycle'
import { resolveCoreLaunch } from './launch'

export const pythonCore = new SidecarLifecycle(() => resolveCoreLaunch(app.getAppPath()))
