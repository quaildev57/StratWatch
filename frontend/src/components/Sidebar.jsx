import Icon from './Icon.jsx'

const groups = [
  {
    label: 'Monitor',
    items: [
      { id: 'overview', label: 'Overview', icon: 'overview' },
      { id: 'cyber', label: 'Cyber intelligence', icon: 'cyber' },
      { id: 'geopolitics', label: 'Geopolitical monitor', icon: 'globe' },
      { id: 'map', label: 'Global incident map', icon: 'map' },
    ],
  },
  {
    label: 'Research',
    items: [
      { id: 'reports', label: 'Intelligence reports', icon: 'report' },
      { id: 'sources', label: 'Source registry', icon: 'sources' },
      { id: 'saved', label: 'Saved investigations', icon: 'saved' },
    ],
  },
]

export const pageTitles = Object.fromEntries(groups.flatMap((group) => group.items.map(({ id, label }) => [id, label])))
pageTitles.settings = 'Settings'

export default function Sidebar({ activePage, onNavigate }) {
  return (
    <aside className="sidebar">
      <button className="brand" type="button" onClick={() => onNavigate('overview')} aria-label="StratWatch overview">
        <span className="brand-mark">S</span>
        <span className="brand-copy"><strong>StratWatch</strong><small>Open-source intelligence</small></span>
      </button>

      <nav className="side-navigation" aria-label="Primary navigation">
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <p className="nav-heading">{group.label}</p>
            {group.items.map((item) => (
              <button
                className={`nav-item${activePage === item.id ? ' nav-item--active' : ''}`}
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={activePage === item.id ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
              >
                <Icon name={item.icon} size={17} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <button
          className={`nav-item${activePage === 'settings' ? ' nav-item--active' : ''}`}
          type="button"
          onClick={() => onNavigate('settings')}
          aria-current={activePage === 'settings' ? 'page' : undefined}
          aria-label="Settings"
          title="Settings"
        >
          <Icon name="settings" size={17} />
          <span>Settings</span>
        </button>
        <div className="sidebar-footnote"><span className="footnote-mark">SW</span><span>Public sources. Clear provenance.</span></div>
      </div>
    </aside>
  )
}
