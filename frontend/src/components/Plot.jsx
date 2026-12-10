import { useEffect, useRef } from 'react'
export default function Plot({ data, layout, config }) {
  const node = useRef(null)
  useEffect(() => {
    if (!node.current) return undefined
    let active = true
    let plotly
    import('plotly.js-basic-dist-min').then((module) => {
      if (!active || !node.current) return
      plotly = module.default || module
      return plotly.react(node.current, data, layout, config)
    })
    return () => { active = false; if (plotly && node.current) plotly.purge(node.current) }
  }, [data, layout, config])
  return <div className="plotly-root" ref={node} role="img" aria-label="Interactive data visualization" />
}
