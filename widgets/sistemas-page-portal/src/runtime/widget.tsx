import { React, type AllWidgetProps } from 'jimu-core'
import './style.css'
import {
  captacaoSlices,
  captacaoWhere,
  downloadSistemasPlanilha,
  fold,
  formatCoord,
  formatDate,
  formatNumber,
  formatPopulacao,
  formatUpdatedMonth,
  rankMunicipios,
  rankValue,
  sqlEscape,
  tipoSlices,
  titleCase,
  topSistemas,
  uniqueSorted,
  yearCounts,
  type RankMetric,
  type Sistema,
  type Slice
} from './data'
import { useSistemasWebMap } from './webmap'
import PortalLoader from './portal-loader'

const PORTAL_SITE_URL = 'https://portaldaagua.sihs.ba.gov.br/'
const PAGE_SIZE = 18
const EXPORT_PIN = '0112'

const Widget = (props: AllWidgetProps<any>) => {
  const mapNodeRef = React.useRef<HTMLDivElement>(null)
  const [municipio, setMunicipio] = React.useState('Todos')
  const [tiposOn, setTiposOn] = React.useState<string[]>([])
  const [captacoesOn, setCaptacoesOn] = React.useState<string[]>([])
  const [busca, setBusca] = React.useState('')
  const [dateFrom, setDateFrom] = React.useState('')
  const [dateTo, setDateTo] = React.useState('')
  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [page, setPage] = React.useState(1)
  const [view, setView] = React.useState<'painel' | 'listagem' | 'ranking'>('painel')
  const [rankMetric, setRankMetric] = React.useState<RankMetric>('populacao')
  const [minPop, setMinPop] = React.useState('')
  const [chartTab, setChartTab] = React.useState<'tipo' | 'captacao'>('tipo')
  const [isMobile, setIsMobile] = React.useState(false)
  const [collapsed, setCollapsed] = React.useState(false)
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [spatialHint, setSpatialHint] = React.useState(false)
  const [filterBusy, setFilterBusy] = React.useState(false)
  const [spatialBusy, setSpatialBusy] = React.useState(false)
  const [pinOpen, setPinOpen] = React.useState(false)
  const [pinValue, setPinValue] = React.useState('')
  const [pinError, setPinError] = React.useState('')
  const [detailOpen, setDetailOpen] = React.useState(true)
  const filtersReady = React.useRef(false)

  const onSelect = React.useCallback((id: number | null) => {
    setSelectedId(id)
    if (id != null) setDetailOpen(true)
  }, [])
  const onMunicipioRef = React.useRef<(nome: string) => void>(() => undefined)

  const { loading, error, systems, census, updatedAt, spatialIds, applyWhere, zoomToSistema, releaseSistema, clearMark, zoomToMunicipio, resize } = useSistemasWebMap(mapNodeRef, onSelect, onMunicipioRef)

  const portalLogoUrl = `${props.context.folderUrl}dist/runtime/assets/portal-hero.png`
  const brasaoUrl = `${props.context.folderUrl}dist/runtime/assets/brasao.png`

  const yearBounds = React.useMemo(() => {
    const years = systems.map((item) => item.ano).filter((item): item is number => item != null)
    if (!years.length) return { min: 1990, max: new Date().getUTCFullYear() }
    return { min: Math.min(...years), max: Math.max(...years) }
  }, [systems])

  React.useEffect(() => {
    const media = window.matchMedia('(max-width: 860px)')
    const sync = () => {
      const mobile = media.matches
      setIsMobile(mobile)
      setCollapsed(mobile)
      if (mobile) setFiltersOpen(false)
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  const municipios = React.useMemo(
    () => uniqueSorted(systems.map((item) => item.municipio)),
    [systems]
  )
  const tipos = React.useMemo(
    () => uniqueSorted(systems.map((item) => item.tipo)),
    [systems]
  )
  const captacoes = React.useMemo(
    () => uniqueSorted(systems.map((item) => item.captacao)),
    [systems]
  )
  const captacaoOriginais = React.useMemo(
    () => uniqueSorted(systems.map((item) => item.captacaoOriginal)),
    [systems]
  )

  const insideMunicipio = React.useMemo(
    () => (spatialIds ? new Set(spatialIds) : null),
    [spatialIds]
  )

  const filtered = React.useMemo(() => {
    const term = fold(busca)
    const pop = Number(minPop)
    const popOn = minPop.trim() !== '' && Number.isFinite(pop) && pop > 0
    const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : null
    const toMs = dateTo ? Date.parse(`${dateTo}T00:00:00Z`) + 86400000 : null
    return systems.filter((item) => {
      if (insideMunicipio && !insideMunicipio.has(item.id)) return false
      if (tiposOn.length && !tiposOn.includes(item.tipo)) return false
      if (captacoesOn.length && !captacoesOn.includes(item.captacao)) return false
      if (popOn && (item.populacao == null || item.populacao < pop)) return false
      if (fromMs != null && (item.implantacao == null || item.implantacao < fromMs)) return false
      if (toMs != null && (item.implantacao == null || item.implantacao >= toMs)) return false
      if (term && !fold(item.localidade).includes(term) && !fold(item.municipio).includes(term)) return false
      return true
    })
  }, [systems, insideMunicipio, tiposOn, captacoesOn, busca, dateFrom, dateTo, minPop])

  React.useEffect(() => {
    setPage(1)
  }, [municipio, tiposOn, captacoesOn, busca, dateFrom, dateTo, minPop])

  const where = React.useMemo(() => {
    const parts: string[] = []
    if (tiposOn.length) parts.push(`(${tiposOn.map((item) => `tipo_sistema LIKE '${sqlEscape(item)}%'`).join(' OR ')})`)
    if (captacoesOn.length) parts.push(captacaoWhere(captacoesOn, captacaoOriginais))
    const pop = Number(minPop)
    if (minPop.trim() !== '' && Number.isFinite(pop) && pop > 0) parts.push(`populacao_atendida >= ${pop}`)
    if (busca.trim()) {
      const term = sqlEscape(busca.trim().toUpperCase())
      parts.push(`(UPPER(localidade) LIKE '%${term}%' OR UPPER(municipio) LIKE '%${term}%')`)
    }
    if (dateFrom) parts.push(`data >= DATE '${dateFrom}'`)
    if (dateTo) {
      const end = new Date(`${dateTo}T00:00:00Z`)
      end.setUTCDate(end.getUTCDate() + 1)
      parts.push(`data < DATE '${end.toISOString().slice(0, 10)}'`)
    }
    return parts.join(' AND ') || '1=1'
  }, [tiposOn, captacoesOn, captacaoOriginais, busca, dateFrom, dateTo, minPop])

  React.useEffect(() => {
    applyWhere(where)
  }, [where, applyWhere])

  React.useEffect(() => {
    if (loading) return
    if (!filtersReady.current) {
      filtersReady.current = true
      return
    }
    setFilterBusy(true)
    const timer = window.setTimeout(() => setFilterBusy(false), 550)
    return () => window.clearTimeout(timer)
  }, [loading, tiposOn, captacoesOn, busca, minPop, dateFrom, dateTo])

  const runSpatial = (value: string) => {
    setSpatialBusy(true)
    const task = !value || value === 'Todos' ? zoomToMunicipio('') : zoomToMunicipio(value)
    return Promise.resolve(task).finally(() => setSpatialBusy(false))
  }

  const selected = filtered.find((item) => item.id === selectedId) || systems.find((item) => item.id === selectedId) || null
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const tipoData = React.useMemo(() => tipoSlices(filtered), [filtered])
  const captacaoData = React.useMemo(() => captacaoSlices(filtered), [filtered])
  const anos = React.useMemo(() => yearCounts(filtered), [filtered])
  const popAtendida = filtered.reduce((sum, item) => sum + (item.populacao || 0), 0)
  const municipiosAtendidos = new Set(filtered.map((item) => item.municipio)).size

  const censoAtual = React.useMemo(() => {
    if (municipio === 'Todos') {
      return census.reduce((sum, item) => ({
        populacao: sum.populacao + item.populacao,
        domicilios: sum.domicilios + item.domicilios,
        nome: 'Bahia'
      }), { populacao: 0, domicilios: 0, nome: 'Bahia' })
    }
    const hit = census.find((item) => item.chave === fold(municipio))
    return {
      populacao: hit?.populacao || 0,
      domicilios: hit?.domicilios || 0,
      nome: hit?.nome || titleCase(municipio)
    }
  }, [census, municipio])

  React.useEffect(() => {
    if (view !== 'painel') return
    const timer = window.setTimeout(() => resize(), 240)
    return () => window.clearTimeout(timer)
  }, [view, collapsed, resize])

  const ranking = React.useMemo(() => rankMunicipios(filtered, rankMetric), [filtered, rankMetric])
  const maiores = React.useMemo(() => topSistemas(filtered), [filtered])
  const rankMax = Math.max(...ranking.map((item) => rankValue(item, rankMetric)), 1)

  const activeFilters = [municipio !== 'Todos', tiposOn.length > 0, captacoesOn.length > 0, Boolean(busca.trim()), minPop.trim() !== '', Boolean(dateFrom || dateTo)].filter(Boolean).length

  const togglePick = (current: string[], key: string) => (
    current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
  )

  const setDateBound = (edge: 'from' | 'to', value: string) => {
    const from = edge === 'from' ? value : dateFrom
    const to = edge === 'to' ? value : dateTo
    if (from && to && from > to) {
      setDateFrom(to)
      setDateTo(from)
      return
    }
    if (edge === 'from') setDateFrom(value)
    else setDateTo(value)
  }

  const applyPeriod = (from: string, to: string) => {
    if (dateFrom === from && dateTo === to) {
      setDateFrom('')
      setDateTo('')
      return
    }
    setDateFrom(from)
    setDateTo(to)
  }

  const clearFilters = () => {
    setMunicipio('Todos')
    setTiposOn([])
    setCaptacoesOn([])
    setBusca('')
    setMinPop('')
    setDateFrom('')
    setDateTo('')
    setSelectedId(null)
    clearMark()
    runSpatial('Todos')
  }

  const chooseMunicipio = (value: string) => {
    setMunicipio(value)
    setSelectedId(null)
    clearMark()
    runSpatial(value)
  }

  onMunicipioRef.current = (nome: string) => {
    const hit = municipios.find((item) => fold(item) === fold(nome))
    const value = hit || nome.toUpperCase()
    if (fold(municipio) === fold(value)) chooseMunicipio('Todos')
    else chooseMunicipio(value)
  }

  const leaveSistema = () => {
    setSelectedId(null)
    releaseSistema()
  }

  const askExportPin = () => {
    setPinValue('')
    setPinError('')
    setPinOpen(true)
  }

  const confirmExport = () => {
    if (pinValue.trim() !== EXPORT_PIN) {
      setPinError('PIN incorreto. A exportação é só para pessoas autorizadas.')
      return
    }
    setPinOpen(false)
    setPinValue('')
    setPinError('')
    downloadSistemasPlanilha(filtered)
  }

  const chooseSistema = (item: Sistema) => {
    if (selectedId === item.id) {
      leaveSistema()
      return
    }
    setSelectedId(item.id)
    setDetailOpen(true)
    setView('painel')
    zoomToSistema(item.id)
  }

  const pageClass = [
    'sa-page',
    'jimu-widget',
    collapsed ? 'is-collapsed' : '',
    isMobile ? 'is-mobile' : '',
    isMobile && !collapsed ? 'is-drawer-open' : ''
  ].filter(Boolean).join(' ')

  return (
    <div className={pageClass}>
      {pinOpen && (
        <form
          className="sa-pin"
          onSubmit={(event) => {
            event.preventDefault()
            confirmExport()
          }}
        >
          <div className="sa-pin__card">
            <strong>Exportação autorizada</strong>
            <p>Esta função é só para pessoas autorizadas. Informe o PIN para baixar a planilha.</p>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={8}
              value={pinValue}
              placeholder="PIN"
              aria-label="PIN de autorização"
              onChange={(event) => {
                setPinValue(event.target.value)
                if (pinError) setPinError('')
              }}
            />
            {pinError && <em>{pinError}</em>}
            <div className="sa-pin__actions">
              <button type="button" onClick={() => setPinOpen(false)}>Cancelar</button>
              <button type="submit">Exportar</button>
            </div>
          </div>
        </form>
      )}
      {isMobile && !collapsed && (
        <button type="button" className="sa-backdrop" aria-label="Fechar menu" onClick={() => setCollapsed(true)} />
      )}

      <aside className="sa-side" aria-label="Menu dos Sistemas de Abastecimento">
        <div className="sa-side__brand">
          <div className="sa-side__identity">
            <a className="sa-brand-btn" href={PORTAL_SITE_URL} target="_blank" rel="noopener noreferrer" title="Abrir Portal da Água" aria-label="Abrir Portal da Água">
              <img src={portalLogoUrl} alt="Portal da Água" />
            </a>
            <span className="sa-side__titles">
              <strong>Sistemas de Abastecimento</strong>
              <em>Bahia</em>
            </span>
            <button type="button" className="sa-side__chevron" onClick={() => setCollapsed((open) => !open)} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}>
              <ChevronIcon collapsed={collapsed} />
            </button>
          </div>
        </div>

        <nav className="sa-side__nav">
          <button type="button" className={view === 'painel' ? 'is-active' : ''} onClick={() => { setView('painel'); if (isMobile) setCollapsed(true) }}>
            <span className="sa-ico"><IconPainel /></span>
            <span className="sa-side__label">Painel</span>
          </button>
          <button type="button" className={view === 'ranking' ? 'is-active' : ''} onClick={() => { setView('ranking'); if (isMobile) setCollapsed(true) }}>
            <span className="sa-ico"><IconRank /></span>
            <span className="sa-side__label">Ranking</span>
          </button>
          <button type="button" className={view === 'listagem' ? 'is-active' : ''} onClick={() => { setView('listagem'); if (isMobile) setCollapsed(true) }}>
            <span className="sa-ico"><IconList /></span>
            <span className="sa-side__label">Listagem</span>
          </button>
        </nav>

        <footer className="sa-side__foot">
          <img className="sa-side__brasao" src={brasaoUrl} alt="Brasão do Estado da Bahia" />
          <div className="sa-side__foot-text">
            <small>Secretaria de</small>
            <strong>Infraestrutura Hídrica e Saneamento</strong>
            <b>SIHS</b>
          </div>
        </footer>
      </aside>

      <div className="sa-shell">
        <header className={`sa-top${isMobile && !filtersOpen ? ' is-compact' : ''}`}>
          <div className="sa-top__bar">
            <button type="button" className="sa-menu-btn" onClick={() => setCollapsed((open) => !open)} aria-label={collapsed ? 'Abrir menu' : 'Recolher menu'}>
              <MenuIcon open={!collapsed && isMobile} />
            </button>
            <button type="button" className="sa-filters-toggle" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}>
              <span>Filtros</span>
              {activeFilters > 0 && <b>{activeFilters}</b>}
              <svg viewBox="0 0 24 24" aria-hidden="true">{filtersOpen ? <path d="M6 15l6-6 6 6" /> : <path d="M6 9l6 6 6-6" />}</svg>
            </button>
          </div>
          <div className="sa-filters">
            <div className="sa-field">
              <span className="sa-field__name">
                Município
                <button
                  type="button"
                  className={`sa-info${spatialHint ? ' is-on' : ''}${municipio !== 'Todos' ? ' is-live' : ''}`}
                  aria-label="Filtro espacial de município"
                  aria-expanded={spatialHint}
                  onClick={() => setSpatialHint((open) => !open)}
                >
                  i
                </button>
              </span>
              <select aria-label="Município" value={municipio} onChange={(event) => chooseMunicipio(event.target.value)}>
                <option value="Todos">Todos</option>
                {municipios.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}
              </select>
              {spatialHint && (
                <p className="sa-info__note">
                  Filtro espacial. Entram os sistemas que estão dentro do polígono do município, não os que só têm esse nome no cadastro.
                </p>
              )}
            </div>
            <MultiPick
              label="Tipo de sistema"
              empty="Todos"
              options={tipos}
              selected={tiposOn}
              onChange={setTiposOn}
            />
            <MultiPick
              label="Captação"
              empty="Todas"
              options={captacoes}
              selected={captacoesOn}
              onChange={setCaptacoesOn}
            />
            <Field label="População mínima">
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={minPop}
                placeholder="Qualquer"
                onChange={(event) => setMinPop(event.target.value)}
              />
            </Field>
            <Field label="Data do sistema">
              <div className="sa-dates">
                <input
                  type="date"
                  value={dateFrom}
                  min={`${yearBounds.min}-01-01`}
                  max={dateTo || `${yearBounds.max}-12-31`}
                  aria-label="Sistema a partir de"
                  onChange={(event) => setDateBound('from', event.target.value)}
                />
                <em>até</em>
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || `${yearBounds.min}-01-01`}
                  max={`${yearBounds.max}-12-31`}
                  aria-label="Sistema até"
                  onChange={(event) => setDateBound('to', event.target.value)}
                />
              </div>
            </Field>
            <Field label="Pesquisar localidade" className="sa-field--wide">
              <input type="search" value={busca} placeholder="Nome da localidade" onChange={(event) => setBusca(event.target.value)} />
            </Field>
          </div>
        </header>

        <main className="sa-main">
            <section className={`sa-stage${view !== 'painel' ? ' is-parked' : ''}`}>
              <div className="sa-kpis">
                <article>
                  <span className="sa-kpi__ico"><IconDrop /></span>
                  <div>
                    <small>Sistemas</small>
                    <strong>{formatNumber(filtered.length)}</strong>
                    <em>{[formatUpdatedMonth(updatedAt), censoAtual.nome === 'Bahia' ? '' : censoAtual.nome].filter(Boolean).join(' · ') || 'Recorte atual'}</em>
                  </div>
                </article>
                <article>
                  <span className="sa-kpi__ico"><IconPeople /></span>
                  <div>
                    <small>População atendida</small>
                    <strong>{formatNumber(popAtendida)}</strong>
                    <em>Soma dos sistemas no recorte</em>
                  </div>
                </article>
                <article>
                  <span className="sa-kpi__ico"><IconHome /></span>
                  <div>
                    <small>Municípios</small>
                    <strong>{formatNumber(municipiosAtendidos)}</strong>
                    <em>{census.length ? `IBGE ${formatNumber(censoAtual.populacao)}` : 'No recorte'}</em>
                  </div>
                </article>
              </div>
              <article className="sa-list">
                <header className="sa-list__head">
                  <div className="sa-list__title">
                    <h2>Listagem de sistemas</h2>
                    <p>Sistemas de abastecimento de água da CERB</p>
                  </div>
                  <strong>{formatNumber(filtered.length)}</strong>
                  <button
                    type="button"
                    className="sa-export"
                    disabled={loading || filtered.length === 0}
                    onClick={askExportPin}
                  >
                    Exportar planilha
                  </button>
                  <p className="sa-export__note">Somente pessoas autorizadas</p>
                </header>
                <div className="sa-list__items">
                  {loading && <p className="sa-empty">Carregando sistemas…</p>}
                  {!loading && pageRows.length === 0 && <p className="sa-empty">Nenhum sistema neste recorte.</p>}
                  {pageRows.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className={item.id === selectedId ? 'is-on' : ''}
                      onClick={() => chooseSistema(item)}
                    >
                      <b>{item.localidade}</b>
                      <small>Município de {item.municipio}/BA</small>
                      <em>{titleCase(item.tipo)} · {formatPopulacao(item.populacao)}</em>
                      <em>Lat {formatCoord(item.latitude)} · Long {formatCoord(item.longitude)}</em>
                    </button>
                  ))}
                </div>
                <Pager page={safePage} pageCount={pageCount} onPage={setPage} />
              </article>

              <article className="sa-map" aria-label="Mapa dos sistemas de abastecimento">
                <div className="sa-map__view" ref={mapNodeRef} />
                {!error && (loading || filterBusy || spatialBusy) && (
                  <PortalLoader
                    overlay
                    label={loading ? 'Carregando sistemas' : 'Aplicando filtro'}
                  />
                )}
                {error && <div className="sa-map__status is-error">{error}</div>}
                {selected && (
                  <div className={`sa-map__detail${detailOpen ? '' : ' is-collapsed'}`}>
                    <button
                      type="button"
                      className="sa-map__close"
                      aria-expanded={detailOpen}
                      onClick={() => setDetailOpen((open) => !open)}
                    >
                      {detailOpen ? 'Recolher' : 'Expandir'}
                    </button>
                    <header>
                      <small>Sistema selecionado</small>
                      <strong>{selected.localidade}</strong>
                    </header>
                    {detailOpen && (
                      <dl className="sa-map__facts">
                        <div className="is-wide"><dt>Localidade</dt><dd>{selected.localidade}</dd></div>
                        <div className="is-wide"><dt>Município</dt><dd>{titleCase(selected.municipio)}</dd></div>
                        <div className="is-wide"><dt>Tipo de sistema</dt><dd>{titleCase(selected.tipo)}</dd></div>
                        <div className="is-wide"><dt>Captação</dt><dd>{titleCase(selected.captacao)}</dd></div>
                        <div><dt>População atendida</dt><dd>{formatPopulacao(selected.populacao)}</dd></div>
                        <div><dt>Data do sistema</dt><dd>{formatDate(selected.implantacao)}</dd></div>
                        <div><dt>Latitude</dt><dd>{formatCoord(selected.latitude)}</dd></div>
                        <div><dt>Longitude</dt><dd>{formatCoord(selected.longitude)}</dd></div>
                      </dl>
                    )}
                  </div>
                )}
              </article>

              <div className="sa-charts">
                <article className="sa-chart">
                  <header>
                    <div className="sa-tabs">
                      <button type="button" className={chartTab === 'tipo' ? 'is-on' : ''} onClick={() => setChartTab('tipo')}>Tipo de sistema</button>
                      <button type="button" className={chartTab === 'captacao' ? 'is-on' : ''} onClick={() => setChartTab('captacao')}>Captação</button>
                    </div>
                    <span>{formatNumber(filtered.length)} sistemas</span>
                  </header>
                  <PieChart
                    slices={chartTab === 'tipo' ? tipoData : captacaoData}
                    active={chartTab === 'tipo' ? tiposOn : captacoesOn}
                    onPick={(key) => {
                      if (key === 'Outros') return
                      if (chartTab === 'tipo') setTiposOn(togglePick(tiposOn, key))
                      else setCaptacoesOn(togglePick(captacoesOn, key))
                    }}
                  />
                </article>
                <article className="sa-chart">
                  <HistoryChart rows={anos} dateFrom={dateFrom} dateTo={dateTo} onPick={applyPeriod} />
                </article>
              </div>
            </section>

          {view === 'ranking' && (
            <section className="sa-rank">
              <header className="sa-rank__top">
                <div>
                  <h2>Sistemas por município</h2>
                  <p>O ranking usa os filtros do topo, inclusive a população mínima.</p>
                </div>
                <div className="sa-tabs">
                  <button type="button" className={rankMetric === 'populacao' ? 'is-on' : ''} onClick={() => setRankMetric('populacao')}>População</button>
                  <button type="button" className={rankMetric === 'maior' ? 'is-on' : ''} onClick={() => setRankMetric('maior')}>Maior sistema</button>
                  <button type="button" className={rankMetric === 'quantidade' ? 'is-on' : ''} onClick={() => setRankMetric('quantidade')}>Quantidade</button>
                </div>
              </header>
              <div className="sa-rank__grid">
                <article className="sa-chart">
                  <header>
                    <h3>Municípios</h3>
                    <span>{formatNumber(ranking.length)}</span>
                  </header>
                  <div className="sa-rank__list">
                    {ranking.slice(0, 20).map((item, index) => {
                      const value = rankValue(item, rankMetric)
                      const width = Math.max(4, (value / rankMax) * 100)
                      return (
                        <button type="button" key={item.nome} className={municipio === item.nome ? 'is-on' : ''} onClick={() => chooseMunicipio(municipio === item.nome ? 'Todos' : item.nome)}>
                          <b className={index < 3 ? 'is-medal' : ''}>{index + 1}</b>
                          <span>
                            <strong>{titleCase(item.nome)}</strong>
                            <i><em style={{ width: `${width}%` }} /></i>
                            <small>{formatNumber(item.sistemas)} sistemas · {formatPopulacao(item.populacao)}</small>
                          </span>
                          <em>{rankMetric === 'quantidade' ? formatNumber(item.sistemas) : formatPopulacao(rankMetric === 'maior' ? item.maiorPop : item.populacao)}</em>
                        </button>
                      )
                    })}
                    {!loading && ranking.length === 0 && <p className="sa-empty">Nenhum município neste recorte.</p>}
                  </div>
                </article>
                <article className="sa-chart">
                  <header>
                    <h3>Maiores populações atendidas</h3>
                    <span>Toque para abrir no mapa</span>
                  </header>
                  <div className="sa-rank__wells">
                    {maiores.map((item, index) => (
                      <button type="button" key={item.id} className={item.id === selectedId ? 'is-on' : ''} onClick={() => chooseSistema(item)}>
                        <b>{index + 1}</b>
                        <span>
                          <strong>{item.localidade}</strong>
                          <small>{titleCase(item.municipio)} · {titleCase(item.tipo)}</small>
                        </span>
                        <em>{formatPopulacao(item.populacao)}</em>
                      </button>
                    ))}
                    {!loading && maiores.length === 0 && <p className="sa-empty">Nenhum sistema com população informada.</p>}
                  </div>
                </article>
              </div>
            </section>
          )}

          {view === 'listagem' && (
            <section className="sa-tablecard">
              <header>
                <div>
                  <h2>Listagem de sistemas</h2>
                  <p>{formatNumber(filtered.length)} registros no recorte</p>
                </div>
                {activeFilters > 0 && <button type="button" onClick={clearFilters}>Limpar filtros</button>}
              </header>
              <div className="sa-table__wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Localidade</th>
                      <th>Município</th>
                      <th>Tipo</th>
                      <th>Captação</th>
                      <th>População</th>
                      <th>Data</th>
                      <th>Latitude</th>
                      <th>Longitude</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((item) => (
                      <tr key={item.id} className={item.id === selectedId ? 'is-on' : ''} onClick={() => chooseSistema(item)}>
                        <td>{item.localidade}</td>
                        <td>{titleCase(item.municipio)}</td>
                        <td>{titleCase(item.tipo)}</td>
                        <td>{titleCase(item.captacao)}</td>
                        <td>{formatPopulacao(item.populacao)}</td>
                        <td>{formatDate(item.implantacao)}</td>
                        <td>{formatCoord(item.latitude)}</td>
                        <td>{formatCoord(item.longitude)}</td>
                      </tr>
                    ))}
                    {!loading && pageRows.length === 0 && (
                      <tr><td colSpan={8}>Nenhum sistema neste recorte.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <Pager page={safePage} pageCount={pageCount} onPage={setPage} />
            </section>
          )}
        </main>
      </div>
    </div>
  )
}

const MultiPick = ({ label, empty, options, selected, onChange }: {
  label: string
  empty: string
  options: string[]
  selected: string[]
  onChange: (next: string[]) => void
}) => {
  const [open, setOpen] = React.useState(false)
  const rootRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const summary = selected.length === 0 ? empty : titleCase(selected[0])
  const extra = selected.length > 1 ? selected.length - 1 : 0
  const toggle = (value: string) => {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])
  }
  return (
    <div className={`sa-field sa-multi${open ? ' is-open' : ''}`} ref={rootRef}>
      <span>{label}</span>
      <button type="button" className={`sa-multi__btn${selected.length ? ' is-on' : ''}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <b>{summary}</b>
        {extra > 0 && <i>+{extra}</i>}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="sa-multi__menu" role="listbox" aria-multiselectable="true">
          {selected.length > 0 && (
            <button type="button" className="sa-multi__clear" onClick={() => onChange([])}>Limpar seleção</button>
          )}
          {options.map((item) => {
            const on = selected.includes(item)
            return (
              <label key={item} className={on ? 'is-on' : ''}>
                <input type="checkbox" checked={on} onChange={() => toggle(item)} />
                <span>{titleCase(item)}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

const Field = ({ label, children, className = '' }: { label: string, children: React.ReactNode, className?: string }) => (
  <label className={`sa-field${className ? ` ${className}` : ''}`}>
    <span>{label}</span>
    {children}
  </label>
)

const Pager = ({ page, pageCount, onPage }: { page: number, pageCount: number, onPage: (page: number) => void }) => (
  <div className="sa-pager">
    <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
    <span>{page} / {pageCount}</span>
    <button type="button" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Próxima</button>
  </div>
)

const polar = (cx: number, cy: number, r: number, angle: number) => {
  const rad = (angle * Math.PI) / 180
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
}

const donutSlice = (start: number, sweep: number) => {
  const end = start + sweep
  const large = sweep > 180 ? 1 : 0
  const [x1, y1] = polar(50, 50, 42, start)
  const [x2, y2] = polar(50, 50, 42, end)
  const [x3, y3] = polar(50, 50, 26, end)
  const [x4, y4] = polar(50, 50, 26, start)
  return `M ${x1} ${y1} A 42 42 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A 26 26 0 ${large} 0 ${x4} ${y4} Z`
}

const PieChart = ({ slices, active = [], onPick }: { slices: Slice[], active?: string[], onPick?: (key: string) => void }) => {
  const [hover, setHover] = React.useState<string | null>(null)
  const total = slices.reduce((sum, item) => sum + item.value, 0)
  const focus = hover || (active.length === 1 ? active[0] : '')
  if (!total) return <p className="sa-empty">Sem dados para o gráfico.</p>
  let cursor = -90
  const single = slices.length === 1
  const focused = slices.find((item) => item.key === focus)
  return (
    <div className="sa-pie">
      <div className="sa-pie__ring">
        <svg viewBox="0 0 100 100" role="img" aria-label="Distribuição">
          {single ? (
            <circle cx="50" cy="50" r="34" fill="none" stroke={slices[0].color} strokeWidth="16" />
          ) : slices.map((item) => {
            const sweep = (item.value / total) * 360
            const path = donutSlice(cursor, Math.max(sweep - 1.4, 0.6))
            cursor += sweep
            const dim = (active.length > 0 && !active.includes(item.key) && hover !== item.key) || (hover && hover !== item.key)
            return (
              <path
                key={item.key}
                d={path}
                fill={item.color}
                opacity={dim ? 0.28 : 1}
                onMouseEnter={() => setHover(item.key)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onPick?.(item.key)}
              >
                <title>{item.label}: {formatNumber(item.value)}</title>
              </path>
            )
          })}
        </svg>
        <div className="sa-pie__center">
          <strong>{formatNumber(focused ? focused.value : total)}</strong>
          <small>{focused ? focused.label : 'sistemas'}</small>
        </div>
      </div>
      <ul>
        {slices.map((item) => (
          <li key={item.key} className={active.includes(item.key) || hover === item.key ? 'is-on' : ''} onMouseEnter={() => setHover(item.key)} onMouseLeave={() => setHover(null)} onClick={() => onPick?.(item.key)}>
            <i style={{ background: item.color }} />
            <span>{item.label}</span>
            <b>{Math.round((item.value / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

const periodOf = (year: number, modo: 'decada' | 'ano') => {
  const end = modo === 'decada' ? year + 9 : year
  return { from: `${year}-01-01`, to: `${end}-12-31` }
}

const periodLabel = (year: number, modo: 'decada' | 'ano') => (
  modo === 'decada' ? `Década de ${year}` : String(year)
)

const HistoryChart = ({
  rows,
  dateFrom,
  dateTo,
  onPick
}: {
  rows: Array<{ year: number, value: number }>
  dateFrom: string
  dateTo: string
  onPick: (from: string, to: string) => void
}) => {
  const [modo, setModo] = React.useState<'decada' | 'ano'>('decada')
  const [hover, setHover] = React.useState<number | null>(null)
  const series = React.useMemo(() => {
    if (modo === 'ano') return rows
    const groups = new Map<number, number>()
    rows.forEach((item) => {
      const decade = Math.floor(item.year / 10) * 10
      groups.set(decade, (groups.get(decade) || 0) + item.value)
    })
    return Array.from(groups.entries()).map(([year, value]) => ({ year, value }))
  }, [rows, modo])

  const hovered = series.find((item) => item.year === hover) || null
  const tip = hovered
    ? `${periodLabel(hovered.year, modo)} · ${formatNumber(hovered.value)} sistemas`
    : 'Passe o mouse e clique num período para filtrar'

  return (
    <>
      <header>
        <h3>Histórico de implantação</h3>
        <div className="sa-tabs">
          <button type="button" className={modo === 'decada' ? 'is-on' : ''} onClick={() => { setModo('decada'); setHover(null) }}>Década</button>
          <button type="button" className={modo === 'ano' ? 'is-on' : ''} onClick={() => { setModo('ano'); setHover(null) }}>Ano</button>
        </div>
      </header>
      {!rows.length ? <p className="sa-empty">Sem datas de implantação neste recorte.</p> : (
        <div className="sa-bars">
          <p className="sa-bars__tip">{tip}</p>
          <svg viewBox="0 0 320 128" role="img" aria-label="Sistemas implantados por período">
            <defs>
              <linearGradient id="sa-bar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7ed8ea" />
                <stop offset="100%" stopColor="#0b7c98" />
              </linearGradient>
              <linearGradient id="sa-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16a6c0" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#16a6c0" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {modo === 'decada' ? (
              <DecadeBars series={series} hover={hover} dateFrom={dateFrom} dateTo={dateTo} onHover={setHover} onPick={onPick} />
            ) : (
              <YearArea series={series} hover={hover} dateFrom={dateFrom} dateTo={dateTo} onHover={setHover} onPick={onPick} />
            )}
          </svg>
        </div>
      )}
    </>
  )
}

const DecadeBars = ({
  series,
  hover,
  dateFrom,
  dateTo,
  onHover,
  onPick
}: {
  series: Array<{ year: number, value: number }>
  hover: number | null
  dateFrom: string
  dateTo: string
  onHover: (year: number | null) => void
  onPick: (from: string, to: string) => void
}) => {
  const max = Math.max(...series.map((item) => item.value), 1)
  const slot = 320 / Math.max(series.length, 1)
  return (
    <>
      <line x1="8" y1="100" x2="312" y2="100" stroke="#d5e3ea" strokeWidth="1" />
      {series.map((item, index) => {
        const period = periodOf(item.year, 'decada')
        const active = dateFrom === period.from && dateTo === period.to
        const hot = hover === item.year || active
        const height = Math.max(4, (item.value / max) * 78)
        const barWidth = Math.min(28, slot * 0.62)
        const x = index * slot + (slot - barWidth) / 2
        return (
          <g key={item.year}>
            <rect x={x} y={100 - height} width={barWidth} height={height} rx="4" fill={hot ? '#16a6c0' : 'url(#sa-bar)'} opacity={!hot && hover != null ? 0.4 : 1} pointerEvents="none" />
            {hot && <text className="is-value" x={x + barWidth / 2} y={Math.max(14, 96 - height)} textAnchor="middle" pointerEvents="none">{formatNumber(item.value)}</text>}
            <text x={index * slot + slot / 2} y="116" textAnchor="middle" pointerEvents="none">{item.year}</text>
            <rect
              x={index * slot}
              y="0"
              width={slot}
              height="128"
              fill="transparent"
              onMouseEnter={() => onHover(item.year)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onPick(period.from, period.to)}
            />
          </g>
        )
      })}
    </>
  )
}

const YearArea = ({
  series,
  hover,
  dateFrom,
  dateTo,
  onHover,
  onPick
}: {
  series: Array<{ year: number, value: number }>
  hover: number | null
  dateFrom: string
  dateTo: string
  onHover: (year: number | null) => void
  onPick: (from: string, to: string) => void
}) => {
  const max = Math.max(...series.map((item) => item.value), 1)
  const inner = 304
  const xAt = (index: number) => series.length <= 1 ? 160 : 8 + (index / (series.length - 1)) * inner
  const yAt = (value: number) => 100 - (value / max) * 80
  const line = series.map((item, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index)} ${yAt(item.value)}`).join(' ')
  const area = `${line} L ${xAt(series.length - 1)} 100 L ${xAt(0)} 100 Z`
  const slot = series.length <= 1 ? 320 : inner / (series.length - 1)
  const hovered = series.find((item) => item.year === hover)
  const hoverIndex = hovered ? series.indexOf(hovered) : -1
  return (
    <>
      <line x1="8" y1="100" x2="312" y2="100" stroke="#d5e3ea" strokeWidth="1" />
      <path d={area} fill="url(#sa-area)" />
      <path d={line} fill="none" stroke="#0b7c98" strokeWidth="2" />
      {series.map((item, index) => {
        const showLabel = item.year % 10 === 0 || index === 0 || index === series.length - 1
        return showLabel ? <text key={item.year} x={xAt(index)} y="116" textAnchor="middle">{item.year}</text> : null
      })}
      {series.map((item, index) => {
        const period = periodOf(item.year, 'ano')
        const active = dateFrom === period.from && dateTo === period.to
        const left = index === 0 ? 0 : xAt(index) - slot / 2
        const right = index === series.length - 1 ? 320 : xAt(index) + slot / 2
        return (
          <rect
            key={item.year}
            x={left}
            y="0"
            width={Math.max(right - left, 1)}
            height="128"
            fill={active ? 'rgba(22, 166, 192, 0.16)' : 'transparent'}
            onMouseEnter={() => onHover(item.year)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onPick(period.from, period.to)}
          />
        )
      })}
      {hoverIndex >= 0 && (
        <>
          <line x1={xAt(hoverIndex)} y1="12" x2={xAt(hoverIndex)} y2="100" stroke="#16a6c0" strokeWidth="1.5" />
          <circle cx={xAt(hoverIndex)} cy={yAt(series[hoverIndex].value)} r="3.5" fill="#04364a" />
        </>
      )}
    </>
  )
}

const ChevronIcon = ({ collapsed }: { collapsed: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {collapsed ? <path d="M9 6l6 6-6 6" /> : <path d="M15 6l-6 6 6 6" />}
  </svg>
)

const MenuIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
  </svg>
)

const IconPainel = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="4" y="4" width="7" height="7" rx="1.4" />
    <rect x="13" y="4" width="7" height="4" rx="1.4" />
    <rect x="13" y="10" width="7" height="10" rx="1.4" />
    <rect x="4" y="13" width="7" height="7" rx="1.4" />
  </svg>
)

const IconRank = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 19V10M12 19V5M19 19v-7" />
  </svg>
)

const IconList = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 7h12M8 12h12M8 17h12" />
    <circle cx="4.5" cy="7" r="1" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="17" r="1" fill="currentColor" stroke="none" />
  </svg>
)

const IconDrop = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z" /></svg>
)

const IconPeople = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="9" cy="8" r="2.2" />
    <circle cx="16" cy="9" r="1.7" />
    <path d="M4.5 18c.6-2.4 2.4-3.6 4.5-3.6s3.9 1.2 4.5 3.6M14 14.6c1.6-.2 3 .8 3.6 2.9" />
  </svg>
)

const IconHome = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V20H4z" /><path d="M10 20v-5h4v5" /></svg>
)

export default Widget
