import { Hammer } from 'lucide-react'
import { Card, EmptyState, PageHeader } from '@/components/ui'

export default function ComingSoonPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState icon={<Hammer className="size-10" />} title="Phase 3에서 구현 예정입니다" />
      </Card>
    </>
  )
}
