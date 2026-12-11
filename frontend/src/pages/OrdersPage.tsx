import { Link } from 'react-router'
import { ORDERS_PATH } from '../api/orders'
import { OrderDetails } from '../components/order/OrderDetails'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { useApi } from '../hooks/useApi'
import type { OrderList } from '../types/api'
import styles from './OrdersPage.module.css'

// The logged-in user's orders, newest first (the API's order), each with its keys.
export function OrdersPage() {
  const { data, error, slow, reload } = useApi<OrderList>(ORDERS_PATH, { auth: true })

  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <LoadingState slow={slow} />

  if (data.orders.length === 0) {
    return (
      <div className={styles.empty}>
        <title>Your orders | keyshop</title>
        <h1 className={styles.title}>No orders yet</h1>
        <p>Keys you buy show up here, so you can always find them again.</p>
        <Link to="/store" className={styles.link}>
          Browse the store
        </Link>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <title>Your orders | keyshop</title>
      <h1 className={styles.title}>Your orders</h1>
      <div className={styles.list}>
        {data.orders.map((order) => (
          <OrderDetails key={order.id} order={order} />
        ))}
      </div>
    </div>
  )
}
