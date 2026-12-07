interface PlaceholderPageProps {
  title: string
  description: string
  emoji?: string
}

export function PlaceholderPage({ title, description, emoji = '🏗️' }: PlaceholderPageProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 text-center">
      <div className="text-6xl mb-4">{emoji}</div>
      <h1 className="text-3xl font-bold text-primary mb-3">{title}</h1>
      <p className="text-muted max-w-md">{description}</p>
    </div>
  )
}
