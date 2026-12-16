import { Button } from './Button'
import { Modal } from './Modal'

export function ConfirmDialog({ open, title, message, confirmText = '확인', danger, loading, onConfirm, onClose }: {
  open: boolean
  title: string
  message: string
  confirmText?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm whitespace-pre-line text-slate-600">{message}</p>
    </Modal>
  )
}
