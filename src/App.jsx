import { useEffect, useRef, useState } from 'react'
import { createStompClient, subscribeBlueprint } from './lib/stompClient.js'
import { createSocket } from './lib/socketIoClient.js'

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8080' // Spring
const IO_BASE  = import.meta.env.VITE_IO_BASE  ?? 'http://localhost:3001' // Node/Socket.IO

export default function App() {
  const [tech, setTech] = useState('stomp')
  const [author, setAuthor] = useState('juan')
  const [name, setName] = useState('plano-1')
  const [status, setStatus] = useState('')
  const canvasRef = useRef(null)

  const stompRef = useRef(null)
  const unsubRef = useRef(null)
  const socketRef = useRef(null)

  // Solo se usan en modo 'none'
  const [nonePoints, setNonePoints] = useState([])
  const savedCountRef = useRef(0)

  // Tabla de planos por autor
  const [authorBlueprints, setAuthorBlueprints] = useState([])
  const [authorTotal, setAuthorTotal] = useState(0)

  function drawAll(bp) {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0,0,600,400)
    ctx.beginPath()
    bp.points.forEach((p,i)=> {
      if (i===0) ctx.moveTo(p.x,p.y); else ctx.lineTo(p.x,p.y)
    })
    ctx.stroke()
  }

  // Carga inicial del plano seleccionado
  useEffect(() => {
    const url = tech === 'socketio'
      ? `${IO_BASE}/api/blueprints/${author}/${name}`
      : `${API_BASE}/api/v1/blueprints/${author}/${name}` // stomp y none comparten la misma API REST

    fetch(url)
      .then(r => r.json())
      .then(res => {
        const bp = tech === 'socketio' ? res : res.data
        if (!bp) return
        drawAll(bp)
        if (tech === 'none') {
          setNonePoints(bp.points)
          savedCountRef.current = bp.points.length
        }
      })
      .catch(() => { /* el plano puede no existir aún */ })
  }, [tech, author, name])

  // Conexión de tiempo real (solo stomp / socketio)
  useEffect(() => {
    unsubRef.current?.(); unsubRef.current = null
    stompRef.current?.deactivate?.(); stompRef.current = null
    socketRef.current?.disconnect?.(); socketRef.current = null

    if (tech === 'stomp') {
      const client = createStompClient(API_BASE)
      stompRef.current = client
      client.onConnect = () => {
        unsubRef.current = subscribeBlueprint(client, author, name, (upd)=> {
          drawAll({ points: upd.points })
          fetchAuthorTable()
        })
      }
      client.activate()
    } else if (tech === 'socketio') {
      const s = createSocket(IO_BASE)
      socketRef.current = s
      const room = `blueprints.${author}.${name}`
      s.emit('join-room', room)
      s.on('blueprint-update', (upd)=> { drawAll({ points: upd.points }); fetchAuthorTable() })
    }
    // tech === 'none': sin conexión en tiempo real

    return () => {
      unsubRef.current?.unsubscribe?.(); unsubRef.current = null
      stompRef.current?.deactivate?.()
      socketRef.current?.disconnect?.()
    }
  }, [tech, author, name])

  function onClick(e) {
    const rect = e.target.getBoundingClientRect()
    const point = { x: Math.round(e.clientX - rect.left), y: Math.round(e.clientY - rect.top) }

    if (tech === 'stomp' && stompRef.current?.connected) {
      stompRef.current.publish({ destination: '/app/draw', body: JSON.stringify({ author, name, point }) })
    } else if (tech === 'socketio' && socketRef.current?.connected) {
      const room = `blueprints.${author}.${name}`
      socketRef.current.emit('draw-event', { room, author, name, point })
    } else if (tech === 'none') {
      setNonePoints(prev => {
        const updated = [...prev, point]
        drawAll({ points: updated })
        return updated
      })
    }
  }

  async function fetchAuthorTable() {
    try {
      const res = await fetch(`${API_BASE}/api/v1/blueprints/${author}`)
      const json = await res.json()
      const list = json?.data ? Array.from(json.data) : []
      setAuthorBlueprints(list)
      setAuthorTotal(list.reduce((sum, bp) => sum + bp.points.length, 0))
    } catch {
      setAuthorBlueprints([])
      setAuthorTotal(0)
    }
  }

  useEffect(() => { fetchAuthorTable() }, [author])

  async function handleCreate() {
    try {
      const res = await fetch(`${API_BASE}/api/v1/blueprints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ author, name, points: [] })
      })
      const json = await res.json()
      if (res.ok) {
        setStatus(`Blueprint creado: ${author}/${name}`)
        setNonePoints([]); savedCountRef.current = 0
        drawAll({ points: [] })
      } else {
        setStatus(`Error: ${json.message}`)
      }
      fetchAuthorTable()
    } catch {
      setStatus('Error creando blueprint')
    }
  }

  async function handleSave() {
    const toSave = nonePoints.slice(savedCountRef.current)
    if (toSave.length === 0) {
      setStatus('No hay puntos nuevos por guardar.')
      return
    }
    try {
      for (const p of toSave) {
        await fetch(`${API_BASE}/api/v1/blueprints/${author}/${name}/points`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(p)
        })
      }
      savedCountRef.current = nonePoints.length
      setStatus(`Guardados ${toSave.length} puntos nuevos.`)
      fetchAuthorTable()
    } catch {
      setStatus('Error guardando puntos')
    }
  }

  async function handleDelete() {
    try {
      const res = await fetch(`${API_BASE}/api/v1/blueprints/${author}/${name}`, { method: 'DELETE' })
      const json = await res.json()
      setStatus(res.ok ? `Blueprint eliminado: ${author}/${name}` : `Error: ${json.message}`)
      setNonePoints([]); savedCountRef.current = 0
      drawAll({ points: [] })
      fetchAuthorTable()
    } catch {
      setStatus('Error eliminando blueprint')
    }
  }

  return (
    <div style={{fontFamily:'Inter, system-ui', padding:16, maxWidth:900}}>
      <h2>BluePrints RT – Socket.IO vs STOMP</h2>

      <div style={{display:'flex', gap:8, alignItems:'center', marginBottom:8}}>
        <label>Tecnología:</label>
        <select value={tech} onChange={e=>setTech(e.target.value)}>
          <option value="none">None</option>
          <option value="stomp">STOMP (Spring)</option>
          <option value="socketio">Socket.IO (Node)</option>
        </select>
        <input value={author} onChange={e=>setAuthor(e.target.value)} placeholder="autor"/>
        <input value={name} onChange={e=>setName(e.target.value)} placeholder="plano"/>
      </div>

      <div style={{display:'flex', gap:8, marginBottom:8}}>
        <button onClick={handleCreate}>Crear</button>
        {tech === 'none' && <button onClick={handleSave}>Guardar</button>}
        <button onClick={handleDelete}>Eliminar</button>
      </div>

      {status && <p style={{color:'#555', marginBottom:8}}>{status}</p>}

      <canvas
        ref={canvasRef}
        width={600}
        height={400}
        style={{border:'1px solid #ddd', borderRadius:12}}
        onClick={onClick}
      />
      <p style={{opacity:.7, marginTop:8}}>Tip: abre 2 pestañas y dibuja alternando para ver la colaboración (con STOMP o Socket.IO).</p>

      <h3 style={{marginTop:24}}>Planos de "{author}"</h3>
      <table style={{borderCollapse:'collapse', width:'100%'}}>
        <thead>
          <tr>
            <th style={{textAlign:'left', borderBottom:'1px solid #ddd', padding:4}}>Plano</th>
            <th style={{textAlign:'left', borderBottom:'1px solid #ddd', padding:4}}>Puntos</th>
          </tr>
        </thead>
        <tbody>
          {authorBlueprints.map(bp => (
            <tr key={bp.name}>
              <td style={{padding:4}}>{bp.name}</td>
              <td style={{padding:4}}>{bp.points.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{fontWeight:'bold', marginTop:8}}>Total de puntos: {authorTotal}</p>
    </div>
  )
}