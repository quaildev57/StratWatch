import Icon from './Icon.jsx'

export default function EmptyState({ icon = 'sources', eyebrow = 'No records', title, description, compact = false }) {
  return (
    <div className={`empty-state${compact ? ' empty-state--compact' : ''}`}>
      <span className="empty-icon"><Icon name={icon} size={20} /></span>
      <div>
        <p className="empty-eyebrow">{eyebrow}</p>
        <h3>{title}</h3>
        <p className="empty-description">{description}</p>
      </div>
    </div>
  )
}
