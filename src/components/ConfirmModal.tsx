export interface ConfirmModalProps {
  abierto: boolean
  mensaje: string
  onConfirmar: () => void
  onCancelar: () => void
}

export function ConfirmModal({ abierto, mensaje, onConfirmar, onCancelar }: ConfirmModalProps) {
  if (!abierto) return null
  return (
    <div className="modal d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <div className="modal-dialog modal-dialog-centered modal-sm">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Confirmar acción</h5>
            <button type="button" className="btn-close" onClick={onCancelar} />
          </div>
          <div className="modal-body">{mensaje}</div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onCancelar}>
              Cancelar
            </button>
            <button type="button" className="btn btn-danger" onClick={onConfirmar}>
              Confirmar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
