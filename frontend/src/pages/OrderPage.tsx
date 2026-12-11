import { Link, useLocation, useParams } from 'react-router'
import { orderPath } from '../api/orders'
import { OrderDetails } from '../components/order/OrderDetails'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { Notice } from '../components/ui/Notice'
import { useApi } from '../hooks/useApi'
import type { Order } from '../types/api'
import styles from './OrdersPage.module.css'

// Checkout passes the order it just made, so the success page needs no request.
// After a refresh the state is gone and the page loads the order by id.
export type OrderLocationState = { order: Order; justBought: boolean } | null

export function OrderPage() {
  const { id = '' } = useParams()
  const state = useLocation().state as OrderLocationState
  const fromCheckout = state?.order && String(state.order.id) === id ? state.order : undefined
  const { data, error, slow, reload } = useApi<Order>(fromCheckout ? null : orderPath(id), { auth: true })
  const order = fromCheckout ?? data

  if (error?.status === 404) {
    return (
      <div className={styles.empty}>
        <title>Order not found | keyshop</title>
        <h1 className={styles.title}>Order not found</h1>
        <p>There’s no order #{id} on your account.</p>
        <Link to="/orders" className={styles.link}>
          See your orders
        </Link>
      </div>
    )
  }
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!order) return <LoadingState slow={slow} />

  const justBought = state?.justBought && fromCheckout !== undefined
  const keyCount = order.items.length

  return (
    <div className={styles.page}>
      <title>{`Order #${order.id} | keyshop`}</title>
      <h1 className={styles.title}>{justBought ? 'Thank you for your order!' : `Order #${order.id}`}</h1>
      {justBought && (
        <div className={styles.intro}>
          <Notice tone="success">
            Payment received. Your {keyCount === 1 ? 'key is' : `${keyCount} keys are`} below, and you can always
            find {keyCount === 1 ? 'it' : 'them'} again in <Link to="/orders">your orders</Link>.
          </Notice>
        </div>
      )}
      <OrderDetails order={order} />
      <p className={styles.back}>
        <Link to="/orders" className={styles.link}>
          All orders
        </Link>
        {' · '}
        <Link to="/store" className={styles.link}>
          Continue shopping
        </Link>
      </p>
    </div>
  )
}
