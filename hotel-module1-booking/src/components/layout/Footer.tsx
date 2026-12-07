import { useTranslation } from 'react-i18next'

export function Footer() {
  const { t } = useTranslation()
  const year = new Date().getFullYear()
  return (
    <footer className="bg-primary text-white/80 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center text-white font-bold text-xs">H</span>
            <span className="font-semibold text-white">Grand Hotel</span>
          </div>
          <p className="text-sm">{t('footer.tagline')}</p>
          <p className="text-xs text-white/50">© {year} Grand Hotel. {t('footer.rights')}</p>
        </div>
      </div>
    </footer>
  )
}
