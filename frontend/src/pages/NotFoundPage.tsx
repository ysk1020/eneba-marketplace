import { Link } from 'react-router'
import { PagePlaceholder } from '../components/ui/PagePlaceholder'

export function NotFoundPage() {
  return (
    <PagePlaceholder title="Page not found">
      This page doesn’t exist. <Link to="/">Go to the homepage</Link>.
    </PagePlaceholder>
  )
}
