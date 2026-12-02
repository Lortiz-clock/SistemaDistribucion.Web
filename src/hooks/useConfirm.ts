import { useState } from 'react'

export function useConfirm() {
  const [abierto, setAbierto] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [accion, setAccion] = useState<() => void>(() => () => {})

  const confirmar = (msg: string, cb: () => void) => {
    setMensaje(msg)
    setAccion(() => cb)
    setAbierto(true)
  }

  const ejecutar = () => {
    const cb = accion
    setAbierto(false)
    setMensaje('')
    setAccion(() => () => {})
    cb()
  }

  const cancelar = () => {
    setAbierto(false)
    setMensaje('')
    setAccion(() => () => {})
  }

  return { abierto, mensaje, confirmar, ejecutar, cancelar }
}
