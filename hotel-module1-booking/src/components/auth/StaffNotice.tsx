import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'

export function StaffNotice() {
  const { profile } = useAuth()
  const { t } = useTranslation()

  if (!profile || profile.role === 'guest') return null

  return (
    <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-6 py-4 mb-6 flex items-start gap-3">
      <span className="text-amber-600 text-xl shrink-0">⚠️</span>
      <div>
        <p className="text-sm font-semibold">{t('auth.staffNotice')}</p>
        <p className="text-xs text-amber-700 mt-0.5">
          Current role: <span className="font-mono font-bold uppercase">{profile.role}</span>
        </p>
      </div>
    </div>
  )
}
