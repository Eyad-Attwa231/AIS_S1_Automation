import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Button, StatusBadge, StatCard, EmptyState, ErrorState,
  LoadingState, FormInput, Modal, ConfirmDialog,
} from '../components/shared'

const ALL_STATUSES = [
  'completed', 'confirmed', 'ready', 'resolved', 'available', 'checked_out',
  'pending', 'new',
  'in_progress', 'processing', 'assigned', 'classified', 'cleaning', 'checked_in',
  'cancelled', 'urgent', 'maintenance',
  'dirty', 'occupied', 'unknown_status',
] as const

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-12">
      <h2 className="text-xl font-semibold text-primary mb-4 pb-2 border-b border-border">{title}</h2>
      {children}
    </section>
  )
}

export function ComponentsDemo() {
  const { t } = useTranslation()
  const [modalOpen, setModalOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [nameValue, setNameValue] = useState('')
  const [emailValue, setEmailValue] = useState('')

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-10">
        <h1 className="text-3xl font-bold text-primary">{t('demo.heading')}</h1>
        <p className="text-muted mt-1">{t('demo.subheading')}</p>
      </div>

      {/* STATUS BADGES */}
      <Section title={t('demo.sectionStatus')}>
        <div className="flex flex-wrap gap-2">
          {ALL_STATUSES.map(s => <StatusBadge key={s} status={s} />)}
        </div>
      </Section>

      {/* STAT CARDS */}
      <Section title={t('demo.sectionStat')}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title={t('demo.statGuests')} value="1,284" icon="👥" trend={{ value: '+12% this month', positive: true }} />
          <StatCard title={t('demo.statRooms')} value="42" icon="🛏️" trend={{ value: '-3 since yesterday', positive: false }} />
          <StatCard title={t('demo.statRevenue')} value="$84,200" icon="💰" trend={{ value: '+8% vs last month', positive: true }} />
          <StatCard title={t('demo.statBookings')} value="37" icon="📅" />
        </div>
      </Section>

      {/* BUTTONS */}
      <Section title={t('demo.sectionButton')}>
        <div className="flex flex-wrap gap-3 mb-4">
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" loading>Loading…</Button>
          <Button variant="primary" disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      {/* FORM INPUTS */}
      <Section title={t('demo.sectionInput')}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-xl">
          <FormInput
            label={t('demo.inputLabel')}
            placeholder={t('demo.inputPlaceholder')}
            value={nameValue}
            onChange={e => setNameValue(e.target.value)}
          />
          <FormInput
            label={t('demo.inputEmail')}
            type="email"
            placeholder={t('demo.inputEmailPlaceholder')}
            value={emailValue}
            onChange={e => setEmailValue(e.target.value)}
            hint="We'll never share your email."
          />
          <FormInput
            label="With Error"
            placeholder="Enter something…"
            error="This field is required."
            value=""
            readOnly
          />
        </div>
      </Section>

      {/* EMPTY STATE */}
      <Section title={t('demo.sectionEmpty')}>
        <div className="border border-border rounded-2xl">
          <EmptyState
            icon="📭"
            title={t('components.noData')}
            description={t('components.noDataDescription')}
            action={{ label: 'Add Something', onClick: () => alert('Action clicked!') }}
          />
        </div>
      </Section>

      {/* ERROR STATE */}
      <Section title={t('demo.sectionError')}>
        <div className="border border-border rounded-2xl">
          <ErrorState
            title={t('components.error')}
            description={t('components.errorDescription')}
            onRetry={() => alert('Retry clicked!')}
          />
        </div>
      </Section>

      {/* LOADING STATE */}
      <Section title={t('demo.sectionLoading')}>
        <div className="border border-border rounded-2xl">
          <LoadingState />
        </div>
      </Section>

      {/* MODAL */}
      <Section title={t('demo.sectionModal')}>
        <Button variant="secondary" onClick={() => setModalOpen(true)}>{t('demo.openModal')}</Button>
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={t('demo.modalTitle')}
          footer={
            <>
              <Button variant="outline" onClick={() => setModalOpen(false)}>{t('components.close')}</Button>
              <Button variant="primary" onClick={() => setModalOpen(false)}>{t('components.confirm')}</Button>
            </>
          }
        >
          <p className="text-sm text-muted">{t('demo.modalBody')}</p>
        </Modal>
      </Section>

      {/* CONFIRM DIALOG */}
      <Section title={t('demo.sectionConfirm')}>
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>{t('demo.openConfirm')}</Button>
        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => alert('Confirmed!')}
          title={t('demo.confirmTitle')}
          description={t('demo.confirmBody')}
        />
      </Section>
    </div>
  )
}
