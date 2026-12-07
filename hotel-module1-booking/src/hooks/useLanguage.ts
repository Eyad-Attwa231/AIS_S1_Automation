import { useTranslation } from 'react-i18next'
import { useCallback } from 'react'

export function useLanguage() {
  const { i18n } = useTranslation()
  const isArabic = i18n.language === 'ar'

  const toggleLanguage = useCallback(() => {
    const next = isArabic ? 'en' : 'ar'
    i18n.changeLanguage(next)
    localStorage.setItem('lang', next)
    document.documentElement.lang = next
    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr'
  }, [i18n, isArabic])

  return { isArabic, toggleLanguage, currentLang: i18n.language }
}
