import { useParams } from 'react-router'
import { PagePlaceholder } from '../components/ui/PagePlaceholder'

export function ProductPage() {
  const { slug } = useParams()
  return <PagePlaceholder title="Product">Offers for “{slug}” are coming soon.</PagePlaceholder>
}
