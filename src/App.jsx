import { useEffect, useState, useRef } from 'react'
import './App.css'

const API_BASE = '' // 同源时留空，开发用 Vite 代理到 http://localhost:8080

function App() {
  // 从URL参数获取默认菜单
  const getMenuFromUrl = () => {
    const params = new URLSearchParams(window.location.search)
    const menu = params.get('menu')
    const validMenus = ['dashboard', 'persons', 'devices', 'labs', 'stats', 'mailbox']
    const normalized = validMenus.includes(menu) ? menu : 'dashboard'
    // 人员管理仅管理员可见：无本地令牌时不要落在 persons，避免闪屏或空白页
    if (normalized === 'persons' && !localStorage.getItem('adminToken')) {
      return 'dashboard'
    }
    if (normalized === 'mailbox' && !localStorage.getItem('teacherToken')) {
      return 'dashboard'
    }
    return normalized
  }

  const [activeMenu, setActiveMenu] = useState(getMenuFromUrl())
  const [loading, setLoading] = useState(false)

  // 管理员登录状态
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [adminUser, setAdminUser] = useState(null)
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem('adminToken') || '')
  const [teacherToken, setTeacherToken] = useState(() => localStorage.getItem('teacherToken') || '')
  const [teacherUser, setTeacherUser] = useState(null)
  /** 教师端「邮箱」站内消息（逾期/即将到期提醒） */
  const [mailboxMessages, setMailboxMessages] = useState([])
  const [mailboxUnreadCount, setMailboxUnreadCount] = useState(0)
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [loginUid, setLoginUid] = useState('')
  const [loginPollTimer, setLoginPollTimer] = useState(null)
  const [loginMessage, setLoginMessage] = useState('')
  const [loginUsername, setLoginUsername] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginSubmitting, setLoginSubmitting] = useState(false)
  /** 首次 /api/admin/status 是否已结束，用于避免未登录瞬间误从 persons 踢回首页 */
  const [authChecked, setAuthChecked] = useState(false)

  // 数据状态
  const [cards, setCards] = useState([])
  const [labs, setLabs] = useState([])
  const [stats, setStats] = useState({ total: 0, person: 0, device: 0, lab: 0 })
  
  // 筛选状态
  const [searchText, setSearchText] = useState('')
  const [kindFilter, setKindFilter] = useState('')
  
  // 弹窗状态
  const [modalType, setModalType] = useState(null)
  const [editCard, setEditCard] = useState(null)
  const [lastUid, setLastUid] = useState('')
  const [pollTimer, setPollTimer] = useState(null)

  // 表单状态
  const [cardForm, setCardForm] = useState({
    kind: '人员',
    info: '',
    name: '',
    lab_id: '',
    notes: '',
    username: '',
    password: '',
  })
  const [labForm, setLabForm] = useState({ name: '', rules: '' })
  const [statusMsg, setStatusMsg] = useState('')
  const [statusType, setStatusType] = useState('')
  const [isExistingCard, setIsExistingCard] = useState(false)

  /** device_uid -> device_status 行，用于设备列表实时状态 */
  const [deviceStatusMap, setDeviceStatusMap] = useState({})
  /** 普通教师报修弹窗 */
  const [reportModalCard, setReportModalCard] = useState(null)
  const [reportProblem, setReportProblem] = useState('')
  const [reportSubmitting, setReportSubmitting] = useState(false)

  // 检测是否为移动端（768px以下认为是移动端）
  const isMobile = window.innerWidth <= 768
  const isAdmin = isLoggedIn && adminUser?.role === 'admin'
  const isTeacher = !!teacherUser && !!teacherToken

  // 检查登录状态
  async function checkLoginStatus() {
    if (!adminToken) {
      setAuthChecked(true)
      return
    }

    try {
      const res = await fetch(API_BASE + '/api/admin/status', {
        headers: { 'x-admin-token': adminToken }
      })
      const data = await res.json()

      if (data.isLoggedIn) {
        setIsLoggedIn(true)
        setAdminUser(data.user)
      } else {
        setIsLoggedIn(false)
        setAdminUser(null)
        localStorage.removeItem('adminToken')
        setAdminToken('')
      }
    } catch (err) {
      console.error('检查登录状态失败:', err)
    } finally {
      setAuthChecked(true)
    }
  }

  async function loadMailbox() {
    if (!teacherToken) {
      setMailboxMessages([])
      setMailboxUnreadCount(0)
      return
    }
    try {
      const res = await fetch(API_BASE + '/api/teacher/mailbox', {
        headers: { 'x-teacher-token': teacherToken },
      })
      const data = await res.json()
      if (res.ok) {
        setMailboxMessages(Array.isArray(data.messages) ? data.messages : [])
        setMailboxUnreadCount(data.unreadCount ?? 0)
      }
    } catch (err) {
      console.error('加载邮箱消息失败', err)
    }
  }

  async function markMailboxRead(messageId) {
    try {
      await fetch(API_BASE + '/api/teacher/mailbox/' + messageId + '/read', {
        method: 'POST',
        headers: { 'x-teacher-token': teacherToken },
      })
      await loadMailbox()
    } catch (err) {
      console.error('标记已读失败', err)
    }
  }

  async function checkTeacherStatus() {
    if (!teacherToken) {
      setTeacherUser(null)
      setMailboxMessages([])
      setMailboxUnreadCount(0)
      return
    }
    try {
      const res = await fetch(API_BASE + '/api/teacher/status', {
        headers: { 'x-teacher-token': teacherToken },
      })
      const data = await res.json()
      if (data.isLoggedIn) {
        setTeacherUser(data.user)
        setMailboxUnreadCount(data.unreadCount ?? 0)
        await loadMailbox()
      } else {
        setTeacherUser(null)
        setMailboxMessages([])
        setMailboxUnreadCount(0)
        localStorage.removeItem('teacherToken')
        setTeacherToken('')
      }
    } catch (err) {
      console.error('检查教师登录状态失败:', err)
    }
  }

  async function handlePasswordLogin(e) {
    e?.preventDefault()
    if (!isMobile) {
      setLoginMessage('PC 端请使用刷卡登录')
      return
    }
    if (!loginUsername.trim() || !loginPassword) {
      setLoginMessage('请输入账号和密码')
      return
    }
    setLoginSubmitting(true)
    setLoginMessage('')
    try {
      const res = await fetch(API_BASE + '/api/auth/password-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setLoginMessage(data.error || '登录失败')
        return
      }
      setShowLoginModal(false)
      setLoginUsername('')
      setLoginPassword('')
      stopLoginPoll()
      if (data.loginType === 'admin') {
        setAdminToken(data.token)
        setAdminUser(data.user)
        setIsLoggedIn(true)
        localStorage.setItem('adminToken', data.token)
        setTeacherUser(null)
        setMailboxMessages([])
        setMailboxUnreadCount(0)
        localStorage.removeItem('teacherToken')
        setTeacherToken('')
      } else {
        setTeacherToken(data.token)
        setTeacherUser(data.user)
        setMailboxUnreadCount(data.unreadCount ?? 0)
        localStorage.setItem('teacherToken', data.token)
        await loadMailbox()
        setIsLoggedIn(false)
        setAdminUser(null)
        localStorage.removeItem('adminToken')
        setAdminToken('')
      }
    } catch (err) {
      setLoginMessage('登录失败: ' + err.message)
    } finally {
      setLoginSubmitting(false)
    }
  }

  async function handleTeacherLogout() {
    try {
      await fetch(API_BASE + '/api/teacher/logout', {
        method: 'POST',
        headers: { 'x-teacher-token': teacherToken },
      })
    } catch (err) {
      console.error('教师登出失败:', err)
    }
    setTeacherUser(null)
    setMailboxMessages([])
    setMailboxUnreadCount(0)
    setTeacherToken('')
    localStorage.removeItem('teacherToken')
  }

  // 管理员刷卡登录
  async function handleAdminLogin(uid) {
    try {
      const res = await fetch(API_BASE + '/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid })
      })
      const data = await res.json()
      
      if (res.ok && data.success) {
        setAdminToken(data.token)
        setAdminUser(data.user)
        setIsLoggedIn(true)
        localStorage.setItem('adminToken', data.token)
        setTeacherUser(null)
        setMailboxMessages([])
        setMailboxUnreadCount(0)
        localStorage.removeItem('teacherToken')
        setTeacherToken('')
        setShowLoginModal(false)
        setLoginUid('')
        setLoginMessage('')
        stopLoginPoll()
      } else {
        setLoginMessage(data.error || '登录失败')
      }
    } catch (err) {
      setLoginMessage('登录失败: ' + err.message)
    }
  }

  // 管理员登出
  async function handleLogout() {
    try {
      await fetch(API_BASE + '/api/admin/logout', {
        method: 'POST',
        headers: { 'x-admin-token': adminToken }
      })
    } catch (err) {
      console.error('登出失败:', err)
    }
    
    setIsLoggedIn(false)
    setAdminUser(null)
    setAdminToken('')
    localStorage.removeItem('adminToken')
    if (teacherToken) {
      await handleTeacherLogout()
    }
  }

  // 登录弹窗刷卡轮询 - 使用 ref 来跟踪上次检查时间
  const loginPollStartTimeRef = useRef(0)
  const lastLoginCheckTimeRef = useRef(0)
  
  async function pollLoginCard() {
    try {
      // 使用上次检查时间作为 since 参数，确保能获取到新刷的卡片
      const since = lastLoginCheckTimeRef.current || loginPollStartTimeRef.current || Date.now()
      const res = await fetch(API_BASE + '/last-rfid?since=' + since)
      const data = await res.json()
      
      // 更新上次检查时间
      lastLoginCheckTimeRef.current = Date.now()
      
      // 后端返回格式: { exists: true, card: { uid: "..." } }
      if (data && data.exists && data.card && data.card.uid) {
        // 避免重复处理同一张卡
        if (data.card.uid !== loginUid) {
          setLoginUid(data.card.uid)
          handleAdminLogin(data.card.uid)
        }
      }
    } catch (err) {
      console.error('轮询登录卡片失败:', err)
    }
  }

  function startLoginPoll() {
    if (loginPollTimer) return
    // 记录轮询开始时间
    loginPollStartTimeRef.current = Date.now()
    lastLoginCheckTimeRef.current = 0
    const timer = setInterval(pollLoginCard, 1000)
    setLoginPollTimer(timer)
  }

  function stopLoginPoll() {
    if (loginPollTimer) {
      clearInterval(loginPollTimer)
      setLoginPollTimer(null)
    }
    loginPollStartTimeRef.current = 0
    lastLoginCheckTimeRef.current = 0
  }

  // 加载列表数据
  useEffect(() => {
    loadCards()
    loadLabs()
    loadStats()
    checkLoginStatus()
    checkTeacherStatus()
  }, [])

  useEffect(() => {
    if (!teacherToken) return
    const timer = setInterval(() => {
      checkTeacherStatus()
    }, 60000)
    return () => clearInterval(timer)
  }, [teacherToken])

  useEffect(() => {
    if (activeMenu === 'mailbox' && teacherToken) {
      loadMailbox()
      const timer = setInterval(loadMailbox, 30000)
      return () => clearInterval(timer)
    }
  }, [activeMenu, teacherToken])

  useEffect(() => {
    if (!authChecked) return
    if (!isLoggedIn && activeMenu === 'persons') {
      setActiveMenu('dashboard')
    }
  }, [authChecked, isLoggedIn, activeMenu])

  useEffect(() => {
    if (activeMenu !== 'devices') return
    loadDeviceStatuses()
    const timer = setInterval(loadDeviceStatuses, 4000)
    return () => clearInterval(timer)
  }, [activeMenu])

  async function loadCards() {
    try {
      let url = API_BASE + '/api/cards'
      const params = []
      if (kindFilter) params.push(`kind=${encodeURIComponent(kindFilter)}`)
      if (searchText) params.push(`search=${encodeURIComponent(searchText)}`)
      if (params.length > 0) url += '?' + params.join('&')
      
      const res = await fetch(url)
      const data = await res.json()
      if (res.ok && Array.isArray(data.cards)) {
        setCards(data.cards)
      }
    } catch (e) {
      console.error('加载卡片列表失败', e)
    }
  }

  async function loadLabs() {
    try {
      const res = await fetch(API_BASE + '/api/labs')
      const data = await res.json()
      if (res.ok && Array.isArray(data.labs)) {
        setLabs(data.labs)
        setStats(prev => ({ ...prev, lab: data.labs.length }))
      }
    } catch (e) {
      console.error('加载实验室列表失败', e)
    }
  }

  async function loadStats() {
    try {
      const res = await fetch(API_BASE + '/api/cards')
      const data = await res.json()
      if (res.ok && Array.isArray(data.cards)) {
        const total = data.cards.length
        const person = data.cards.filter(c => c.kind === '人员').length
        const device = data.cards.filter(c => c.kind === '设备').length
        setStats(prev => ({ ...prev, total, person, device }))
      }
    } catch (e) {
      console.error('加载统计失败', e)
    }
  }

  async function loadDeviceStatuses() {
    try {
      const res = await fetch(API_BASE + '/api/device-status')
      const data = await res.json()
      if (res.ok && Array.isArray(data.devices)) {
        const map = {}
        for (const d of data.devices) {
          map[d.device_uid] = d
        }
        setDeviceStatusMap(map)
      }
    } catch (e) {
      console.error('加载设备实时状态失败', e)
    }
  }

  /** 与后端 device_status.status 一致：available / borrowed / damaged / repairing */
  function getDeviceRuntimeStatus(uid) {
    return deviceStatusMap[uid]?.status || 'available'
  }

  function deviceStatusLabel(status) {
    const labels = {
      available: '空闲',
      borrowed: '借用中',
      damaged: '已损坏',
      repairing: '维修中',
    }
    return labels[status] || '空闲'
  }

  function deviceStatusBadgeClass(status) {
    if (status === 'borrowed') return 'device-status-badge borrowed'
    if (status === 'damaged') return 'device-status-badge damaged'
    if (status === 'repairing') return 'device-status-badge repairing'
    return 'device-status-badge idle'
  }

  async function submitDeviceReport() {
    if (!reportModalCard) return
    const text = reportProblem.trim()
    if (!text) {
      alert('请填写设备出现的问题')
      return
    }
    setReportSubmitting(true)
    try {
      const res = await fetch(API_BASE + '/api/device/report-damage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceUid: reportModalCard.uid,
          problem: text,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || '上报失败')
        return
      }
      setReportModalCard(null)
      setReportProblem('')
      await loadDeviceStatuses()
    } catch (e) {
      alert('上报失败：' + e.message)
    } finally {
      setReportSubmitting(false)
    }
  }

  async function adminSetDeviceRuntimeStatus(cardUid, status) {
    try {
      const res = await fetch(API_BASE + '/api/device/admin/runtime-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': adminToken,
        },
        body: JSON.stringify({ deviceUid: cardUid, status }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || '操作失败')
        return
      }
      await loadDeviceStatuses()
    } catch (e) {
      alert('操作失败：' + e.message)
    }
  }

  // 打开弹窗时启动轮询 last-card
  useEffect(() => {
    if (modalType === 'add') {
      setStatusMsg('请将卡片靠近读卡器...')
      setStatusType('info')
      setLastUid('')
      // 使用当前时间作为基准，只获取在此时间之后的新卡片
      const startTime = Date.now()
      let lastTempId = 0
      
      const timer = setInterval(async () => {
        try {
          // 使用 since 参数，只获取 startTime 之后的新卡片
          const res = await fetch(API_BASE + '/last-rfid?since=' + startTime)
          const data = await res.json()
          
          if (data.exists && data.card && data.card.uid) {
            // 检查是否是新卡片（tempId 比之前的大）
            const cardTempId = data.card.tempId || 0
            if (cardTempId > lastTempId) {
              lastTempId = cardTempId
              setLastUid(data.card.uid)
              
              // 检查是否是已存在的卡片（已有信息）
              if (data.card.isExisting) {
                const existingInfo = data.card.existingInfo || {}
                setIsExistingCard(true)
                setStatusMsg(
                  `⚠️ 该卡片已有信息：${existingInfo.info || '无详细信息'}（类型：${existingInfo.kind || '未知'}）请换一张卡试试`
                )
                setStatusType('warning')
                // 预填充已有信息
                if (existingInfo.kind) {
                  setCardForm(prev => ({ ...prev, kind: existingInfo.kind }))
                }
                if (existingInfo.info) {
                  setCardForm(prev => ({ ...prev, info: existingInfo.info }))
                }
              } else {
                // 新卡片
                setIsExistingCard(false)
                setStatusMsg(`已读取到卡片 UID：${data.card.uid}，请填写信息并保存`)
                setStatusType('success')
                // 清空表单
                setCardForm(emptyPersonForm())
              }
            }
          }
        } catch (e) {
          setStatusMsg('获取 UID 失败：' + e.message)
          setStatusType('error')
        }
      }, 1000)
      setPollTimer(timer)
      return () => {
        clearInterval(timer)
        setPollTimer(null)
        setLastUid('')
        setStatusMsg('')
        setStatusType('')
        setIsExistingCard(false)
      }
    }
    // 关闭弹窗时清理
    if (!modalType && pollTimer) {
      clearInterval(pollTimer)
      setPollTimer(null)
      setLastUid('')
      setStatusMsg('')
      setStatusType('')
      setIsExistingCard(false)
    }
  }, [modalType])

  const emptyPersonForm = () => ({
    kind: '人员',
    info: '',
    name: '',
    lab_id: '',
    notes: '',
    username: '',
    password: '',
  })

  const openAddModal = () => {
    setCardForm(emptyPersonForm())
    setEditCard(null)
    setIsExistingCard(false)
    setModalType('add')
  }

  const openEditModal = (card) => {
    setCardForm({
      kind: card.kind || '人员',
      info: card.info || '',
      name: card.name || '',
      lab_id: card.lab_id || '',
      notes: card.notes || '',
      username: card.username || '',
      password: '',
    })
    setEditCard(card)
    setModalType('edit')
  }

  const openLabModal = () => {
    setLabForm({ name: '', rules: '' })
    setModalType('lab')
  }

  const closeModal = async () => {
    // 如果取消时有未保存的 UID，清除后端临时缓存
    if (lastUid && modalType === 'add') {
      try {
        await fetch(API_BASE + '/api/clear-pending', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: lastUid })
        })
      } catch (e) {
        console.error('清除临时缓存失败:', e)
      }
    }
    setModalType(null)
    setEditCard(null)
  }

  async function handleSaveCard() {
    if (modalType === 'add' && !lastUid) {
      setStatusMsg('尚未读取到卡片 UID，请先刷卡。')
      setStatusType('error')
      return
    }
    // 检查是否是已存在的卡片，如果是则禁止保存
    if (modalType === 'add' && isExistingCard) {
      setStatusMsg('该卡片已有信息，请换一张卡后再试。')
      setStatusType('error')
      return
    }
    // 根据卡片类型验证必填字段
    if (cardForm.kind === '人员') {
      if (!cardForm.info.trim()) {
        setStatusMsg('信息不能为空。')
        setStatusType('error')
        return
      }
      if (!cardForm.username.trim()) {
        setStatusMsg('请设置登录账号。')
        setStatusType('error')
        return
      }
      if (modalType === 'add' && (!cardForm.password || cardForm.password.length < 6)) {
        setStatusMsg('请设置至少 6 位的登录密码。')
        setStatusType('error')
        return
      }
      if (modalType === 'edit' && cardForm.password && cardForm.password.length < 6) {
        setStatusMsg('新密码至少 6 位，留空则不修改密码。')
        setStatusType('error')
        return
      }
    } else {
      // 设备卡片验证名称
      if (!cardForm.name.trim()) {
        setStatusMsg('设备名称不能为空。')
        setStatusType('error')
        return
      }
    }
    setLoading(true)
    try {
      let res
      const labIdValue = cardForm.lab_id ? parseInt(cardForm.lab_id, 10) : null
      const personAccountPayload =
        cardForm.kind === '人员'
          ? {
              username: cardForm.username.trim(),
              ...(cardForm.password ? { password: cardForm.password } : {}),
            }
          : {}
      if (modalType === 'add') {
        // 新增
        res = await fetch(API_BASE + '/rfid-register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
          body: JSON.stringify({
            uid: lastUid,
            kind: cardForm.kind,
            info: cardForm.kind === '人员' ? cardForm.info : null,
            name: cardForm.kind === '设备' ? cardForm.name : null,
            lab_id: cardForm.kind === '设备' ? labIdValue : null,
            notes: cardForm.kind === '设备' ? cardForm.notes : null,
            ...personAccountPayload,
            ...(cardForm.kind === '人员' ? { password: cardForm.password } : {}),
          }),
        })
      } else {
        // 编辑
        res = await fetch(API_BASE + '/api/cards/' + editCard.uid, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
          body: JSON.stringify({
            kind: cardForm.kind,
            info: cardForm.kind === '人员' ? cardForm.info : null,
            name: cardForm.kind === '设备' ? cardForm.name : null,
            lab_id: cardForm.kind === '设备' ? labIdValue : null,
            notes: cardForm.kind === '设备' ? cardForm.notes : null,
            ...personAccountPayload,
          }),
        })
      }
      const data = await res.json()
      if (res.ok) {
        setStatusMsg(modalType === 'add' ? '卡片已保存' : '卡片已更新')
        setStatusType('success')
        await loadCards()
        await loadStats()
        closeModal()
      } else if (res.status === 409 && data.error === '已有信息') {
        setStatusMsg('该卡片已有信息：' + (data.card.info || '无') + '（类型：' + (data.card.kind || '未知') + '）')
        setStatusType('warning')
      } else {
        setStatusMsg(data.error || '保存失败')
        setStatusType('error')
      }
    } catch (e) {
      setStatusMsg('保存失败：' + e.message)
      setStatusType('error')
    } finally {
      setLoading(false)
    }
  }

  async function handleDeleteCard(card) {
    if (!confirm('确定要删除这张卡片吗？')) return
    try {
      const res = await fetch(API_BASE + '/api/cards/' + card.uid, {
        method: 'DELETE',
        headers: { 'x-admin-token': adminToken }
      })
      if (res.ok) {
        await loadCards()
        await loadStats()
      } else {
        const data = await res.json()
        alert(data.error || '删除失败')
      }
    } catch (e) {
      alert('删除失败：' + e.message)
    }
  }

  const handleSearch = () => {
    loadCards()
  }

  const handleReset = () => {
    setSearchText('')
    setKindFilter('')
    loadCards()
  }

  async function handleSaveLab() {
    if (!labForm.name.trim()) {
      setStatusMsg('实验室名称不能为空')
      setStatusType('error')
      return
    }
    setLoading(true)
    try {
      const res = await fetch(API_BASE + '/api/labs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
        body: JSON.stringify({
          name: labForm.name,
          rules: labForm.rules,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        setStatusMsg('实验室已保存')
        setStatusType('success')
        await loadLabs()
        closeModal()
      } else {
        setStatusMsg(data.error || '保存失败')
        setStatusType('error')
      }
    } catch (e) {
      setStatusMsg('保存失败：' + e.message)
      setStatusType('error')
    } finally {
      setLoading(false)
    }
  }

  const getTagClass = (kind) => {
    if (kind === '人员') return 'tag tag-person'
    if (kind === '设备') return 'tag tag-device'
    return 'tag tag-unknown'
  }

  const formatDate = (dateStr) => {
    if (!dateStr) return '-'
    return new Date(dateStr).toLocaleString('zh-CN')
  }

  return (
    <div className="layout">
      {/* 左侧导航栏 */}
      <aside className="sidebar">
        <div className="logo">
          <span className="logo-icon">📋</span>
          <span>实验室设备管理</span>
        </div>
        <nav className="nav-menu">
          <div className="nav-section">
            <div className="nav-title">系统首页</div>
            <button
              className={activeMenu === 'dashboard' ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveMenu('dashboard')}
            >
              <span className="nav-icon">🏠</span>
              系统首页
            </button>
          </div>
          
          <div className="nav-section">
            <div className="nav-title">信息管理</div>
            {isLoggedIn && (
              <button
                className={activeMenu === 'persons' ? 'nav-item active' : 'nav-item'}
                onClick={() => setActiveMenu('persons')}
              >
                <span className="nav-icon">👤</span>
                人员管理
              </button>
            )}
            <button
              className={activeMenu === 'devices' ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveMenu('devices')}
            >
              <span className="nav-icon">🔧</span>
              设备管理
            </button>
            <button
              className={activeMenu === 'labs' ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveMenu('labs')}
            >
              <span className="nav-icon">🏢</span>
              实验室管理
            </button>
            <a
              href="http://localhost:5173/borrow.html"
              className="nav-item"
              style={{ textDecoration: 'none', display: 'flex', alignItems: 'center' }}
            >
              <span className="nav-icon">📤</span>
              借用登记
            </a>
            {isTeacher && (
              <button
                className={activeMenu === 'mailbox' ? 'nav-item active' : 'nav-item'}
                onClick={() => setActiveMenu('mailbox')}
              >
                <span className="nav-icon">📧</span>
                邮箱
                {mailboxUnreadCount > 0 && (
                  <span className="nav-mail-badge">{mailboxUnreadCount}</span>
                )}
              </button>
            )}
          </div>
          
          <div className="nav-section">
            <div className="nav-title">数据统计</div>
            <button
              className={activeMenu === 'stats' ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveMenu('stats')}
            >
              <span className="nav-icon">📊</span>
              数据统计
            </button>
          </div>
        </nav>
      </aside>

      {/* 主内容区 */}
      <div className="main">
        {/* 顶部栏 */}
        <header className="topbar">
          <div className="breadcrumb">
            <span>首页</span>
            <span className="separator">/</span>
            <span>
              {activeMenu === 'dashboard' && '系统首页'}
              {activeMenu === 'persons' && '人员管理'}
              {activeMenu === 'devices' && '设备管理'}
              {activeMenu === 'labs' && '实验室管理'}
              {activeMenu === 'borrow' && '借用登记'}
              {activeMenu === 'stats' && '数据统计'}
              {activeMenu === 'mailbox' && '邮箱'}
            </span>
          </div>
          <div className="topbar-user">
            {isLoggedIn ? (
              <>
                <span className="user-avatar">👤</span>
                <span>{adminUser?.name || '管理员'}</span>
                <button className="logout-btn" onClick={handleLogout}>退出</button>
              </>
            ) : isTeacher ? (
              <>
                <span className="user-avatar">👨‍🏫</span>
                <span>{teacherUser?.name || teacherUser?.username}</span>
                <button
                  type="button"
                  className="topbar-mailbox-link"
                  onClick={() => setActiveMenu('mailbox')}
                >
                  📧 邮箱
                  {mailboxUnreadCount > 0 && (
                    <span className="topbar-mail-badge">{mailboxUnreadCount}</span>
                  )}
                </button>
                <button className="logout-btn" onClick={handleTeacherLogout}>退出</button>
              </>
            ) : (
              <button
                className="login-btn"
                onClick={() => {
                  setShowLoginModal(true)
                  setLoginMessage('')
                  setLoginUsername('')
                  setLoginPassword('')
                  if (isMobile) {
                    stopLoginPoll()
                  } else {
                    startLoginPoll()
                  }
                }}
              >
                {isMobile ? '密码登录' : '刷卡登录'}
              </button>
            )}
          </div>
        </header>

        {/* 内容区 */}
        <main className="content">
          {/* 系统首页 */}
          {activeMenu === 'dashboard' && (
            <div className="dashboard">
              <h2>欢迎使用 RFID 实验室设备管理系统</h2>
              <div className="dashboard-stats">
                <div className="stat-card blue">
                  <div className="stat-icon">💳</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.total}</div>
                    <div className="stat-label">总卡片数</div>
                  </div>
                </div>
                <div  className="stat-card green">
                  <div className="stat-icon">👤</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.person}</div>
                    <div className="stat-label">人员卡</div>
                  </div>
                </div>
                <div className="stat-card orange">
                  <div className="stat-icon">🔧</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.device}</div>
                    <div className="stat-label">设备卡</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 人员管理（仅管理员登录后可见） */}
          {activeMenu === 'persons' && isLoggedIn && (
            <section className="panel">
              {/* 统计卡片 */}
              <div className="stats-row">
                <div className="stat-box">
                  <h4>人员总数</h4>
                  <div className="number">{stats.person}</div>
                </div>
              </div>

              {/* 工具栏 */}
              <div className="toolbar">
                <div className="filter-group">
                  <input
                    type="text"
                    placeholder="搜索 UID 或姓名..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                  />
                  <button className="btn-primary" onClick={handleSearch}>搜索</button>
                  <button className="btn-default" onClick={handleReset}>重置</button>
                </div>
                {isLoggedIn && (
                  <button className="btn-success" onClick={() => { setCardForm(emptyPersonForm()); openAddModal(); }}>+ 新增人员</button>
                )}
              </div>

              {/* 表格 */}
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>卡片 UID</th>
                      <th>姓名/信息</th>
                      <th>登录账号</th>
                      <th>创建时间</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cards.filter(c => c.kind === '人员').length === 0 ? (
                      <tr>
                        <td colSpan="6" className="empty-cell">
                          <div className="empty-state">
                            <div className="empty-icon">👤</div>
                            <p>暂无人员数据</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      cards.filter(c => c.kind === '人员').map((card) => (
                        <tr key={card.id}>
                          <td>{card.id}</td>
                          <td><code className="uid-code">{card.uid}</code></td>
                          <td>{card.info || '-'}</td>
                          <td>{card.username || '-'}</td>
                          <td>{formatDate(card.created_at)}</td>
                          <td className="actions">
                            {isLoggedIn && (
                              <>
                                <button className="btn-edit" onClick={() => openEditModal(card)}>编辑</button>
                                <button className="btn-delete" onClick={() => handleDeleteCard(card)}>删除</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 教师「邮箱」：站内逾期/到期提醒 */}
          {activeMenu === 'mailbox' && isTeacher && (
            <section className="panel mailbox-panel">
              <h2>邮箱</h2>
              <div className="mailbox-toolbar">
                <span>
                  未读 <strong>{mailboxUnreadCount}</strong> 条
                </span>
                <button type="button" className="btn-default" onClick={loadMailbox}>
                  刷新
                </button>
              </div>
              <div className="mailbox-list">
                {mailboxMessages.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">📭</div>
                    <p>暂无消息</p>
                  </div>
                ) : (
                  mailboxMessages.map((msg) => (
                    <article
                      key={msg.id}
                      className={`mailbox-item ${msg.isRead ? 'read' : 'unread'} ${msg.messageType === 'borrow_overdue' ? 'overdue' : ''}`}
                    >
                      <div className="mailbox-item-head">
                        <h4>{msg.title}</h4>
                        <time>{formatDate(msg.createdAt || msg.created_at)}</time>
                      </div>
                      <p className="mailbox-item-body">{msg.body}</p>
                      {!msg.isRead && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => markMailboxRead(msg.id)}
                        >
                          标为已读
                        </button>
                      )}
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          {/* 设备管理 */}
          {activeMenu === 'devices' && (
            <section className="panel">
              {/* 统计卡片 */}
              <div className="stats-row">
                <div className="stat-box">
                  <h4>设备总数</h4>
                  <div className="number">{stats.device}</div>
                </div>
              </div>

              {/* 工具栏 */}
              <div className="toolbar">
                <div className="filter-group">
                  <input
                    type="text"
                    placeholder="搜索 UID 或设备名称..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                  />
                  <button className="btn-primary" onClick={handleSearch}>搜索</button>
                  <button className="btn-default" onClick={handleReset}>重置</button>
                </div>
                {isLoggedIn && (
                  <button className="btn-success" onClick={() => { setCardForm({ kind: '设备', info: '', name: '', lab_id: '', notes: '' }); openAddModal(); }}>+ 新增设备</button>
                )}
              </div>

              {/* 表格 */}
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>当前状态</th>
                      <th>设备名称</th>
                      <th>所属实验室</th>
                      <th>注意事项</th>
                      <th>创建时间</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cards.filter(c => c.kind === '设备').length === 0 ? (
                      <tr>
                        <td colSpan="7" className="empty-cell">
                          <div className="empty-state">
                            <div className="empty-icon">🔧</div>
                            <p>暂无设备数据</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      cards.filter(c => c.kind === '设备').map((card) => (
                        <tr key={card.id}>
                          <td>{card.id}</td>
                          <td>
                            <span className={deviceStatusBadgeClass(getDeviceRuntimeStatus(card.uid))}>
                              {deviceStatusLabel(getDeviceRuntimeStatus(card.uid))}
                            </span>
                          </td>
                          <td>{card.name || '-'}</td>
                          <td>{card.lab_name || '-'}</td>
                          <td className="notes-cell">{card.notes || '-'}</td>
                          <td>{formatDate(card.created_at)}</td>
                          <td className="actions">
                            {isTeacher &&
                              !isLoggedIn &&
                              ['available', 'borrowed'].includes(getDeviceRuntimeStatus(card.uid)) && (
                                <button
                                  type="button"
                                  className="btn-report"
                                  onClick={() => {
                                    setReportProblem('')
                                    setReportModalCard(card)
                                  }}
                                >
                                  报修
                                </button>
                              )}
                            {isLoggedIn && (
                              <>
                                {['damaged', 'repairing'].includes(getDeviceRuntimeStatus(card.uid)) && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-maintain"
                                      onClick={() => adminSetDeviceRuntimeStatus(card.uid, 'repairing')}
                                    >
                                      检修
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-resume"
                                      onClick={() => adminSetDeviceRuntimeStatus(card.uid, 'available')}
                                    >
                                      复工
                                    </button>
                                  </>
                                )}
                                <button className="btn-edit" onClick={() => openEditModal(card)}>编辑</button>
                                <button className="btn-delete" onClick={() => handleDeleteCard(card)}>删除</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 实验室管理 */}
          {activeMenu === 'labs' && (
            <section className="panel">
              {/* 统计卡片 */}
              <div className="stats-row">
                <div className="stat-box">
                  <h4>实验室总数</h4>
                  <div className="number">{stats.lab}</div>
                </div>
              </div>

              {/* 工具栏 */}
              <div className="toolbar">
                <div style={{ flex: 1 }}></div>
                {isLoggedIn && (
                  <button className="btn-success" onClick={openLabModal}>+ 新增实验室</button>
                )}
              </div>

              {/* 表格 */}
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>实验室名称</th>
                      <th>规章制度</th>
                      <th>创建时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labs.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="empty-cell">
                          <div className="empty-state">
                            <div className="empty-icon">🏢</div>
                            <p>暂无实验室数据</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      labs.map((lab) => (
                        <tr key={lab.id}>
                          <td>{lab.id}</td>
                          <td>{lab.name}</td>
                          <td className="rules-cell">{lab.rules || '-'}</td>
                          <td>{formatDate(lab.created_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 数据统计 */}
          {activeMenu === 'stats' && (
            <section className="panel">
              <h2>数据统计</h2>
              <div className="stats-placeholder">
                <div className="placeholder-card">
                  <h4>卡片类型分布</h4>
                  <div className="chart-placeholder">
                    <div className="pie-chart-mock">
                      <div className="pie-slice person" style={{ '--percent': `${(stats.person / stats.total * 100) || 0}%` }}></div>
                      <div className="pie-slice device" style={{ '--percent': `${(stats.device / stats.total * 100) || 0}%` }}></div>
                    </div>
                    <div className="pie-legend">
                      <div className="legend-item">
                        <span className="dot person"></span>
                        <span>人员卡 ({stats.person})</span>
                      </div>
                      <div className="legend-item">
                        <span className="dot device"></span>
                        <span>设备卡 ({stats.device})</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* 弹窗 */}
      {modalType && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && closeModal()}>
          <div className="modal">
            <div className="modal-header">
              <h3>
                {modalType === 'add' && '新增卡片'}
                {modalType === 'edit' && '编辑卡片'}
                {modalType === 'lab' && '新增实验室'}
              </h3>
              <button className="close-btn" onClick={closeModal}>×</button>
            </div>
            
            <div className="modal-body">
              {modalType === 'lab' ? (
                // 实验室表单
                <>
                  <div className="form-item">
                    <label>实验室名称</label>
                    <input 
                      type="text" 
                      placeholder="请输入实验室名称"
                      value={labForm.name}
                      onChange={(e) => setLabForm({ ...labForm, name: e.target.value })}
                    />
                  </div>
                  
                  <div className="form-item">
                    <label>规章制度</label>
                    <textarea
                      rows="4"
                      placeholder="请输入实验室规章制度（可选）"
                      value={labForm.rules}
                      onChange={(e) => setLabForm({ ...labForm, rules: e.target.value })}
                    />
                  </div>
                </>
              ) : (
                // 卡片表单
                <>
                  <div className="form-item">
                    <label>卡片 UID</label>
                    <input 
                      type="text" 
                      value={modalType === 'add' ? lastUid : editCard?.uid} 
                      readOnly 
                      placeholder={modalType === 'add' ? '感应后自动填充' : ''}
                    />
                  </div>
                  
                  <div className="form-item">
                    <label>类型</label>
                    <select 
                      value={cardForm.kind}
                      onChange={(e) => setCardForm({ ...cardForm, kind: e.target.value })}
                    >
                      <option value="人员">人员</option>
                      <option value="设备">设备</option>
                    </select>
                  </div>
                  
                  {cardForm.kind === '人员' ? (
                    <>
                      <div className="form-item">
                        <label>信息</label>
                        <textarea
                          rows="3"
                          placeholder="请输入人员信息，如姓名、部门等"
                          value={cardForm.info}
                          onChange={(e) => setCardForm({ ...cardForm, info: e.target.value })}
                        />
                      </div>
                      <div className="form-item">
                        <label>登录账号</label>
                        <input
                          type="text"
                          placeholder="唯一账号，不可重复"
                          value={cardForm.username}
                          onChange={(e) => setCardForm({ ...cardForm, username: e.target.value })}
                        />
                      </div>
                      <div className="form-item">
                        <label>{modalType === 'add' ? '登录密码' : '新密码（留空不修改）'}</label>
                        <input
                          type="password"
                          placeholder={modalType === 'add' ? '至少 6 位' : '不修改请留空'}
                          value={cardForm.password}
                          onChange={(e) => setCardForm({ ...cardForm, password: e.target.value })}
                        />
                      </div>
                    </>
                  ) : (
                    // 设备卡片表单
                    <>
                      <div className="form-item">
                        <label>设备名称</label>
                        <input 
                          type="text" 
                          placeholder="请输入设备名称"
                          value={cardForm.name}
                          onChange={(e) => setCardForm({ ...cardForm, name: e.target.value })}
                        />
                      </div>
                      
                      <div className="form-item">
                        <label>所属实验室</label>
                        <select 
                          value={cardForm.lab_id}
                          onChange={(e) => setCardForm({ ...cardForm, lab_id: e.target.value })}
                        >
                          <option value="">请选择实验室</option>
                          {labs.map((lab) => (
                            <option key={lab.id} value={lab.id}>{lab.name}</option>
                          ))}
                        </select>
                      </div>
                      
                      <div className="form-item">
                        <label>注意事项</label>
                        <textarea
                          rows="3"
                          placeholder="请输入设备使用注意事项（可选）"
                          value={cardForm.notes}
                          onChange={(e) => setCardForm({ ...cardForm, notes: e.target.value })}
                        />
                      </div>
                    </>
                  )}
                </>
              )}
              
              {statusMsg && (
                <div className={`status-msg ${statusType}`}>
                  {statusMsg}
                </div>
              )}
            </div>
            
            <div className="modal-footer">
              <button className="btn-default" onClick={closeModal}>取消</button>
              <button 
                className="btn-primary" 
                disabled={loading || (modalType === 'add' && isExistingCard)}
                onClick={modalType === 'lab' ? handleSaveLab : handleSaveCard}
              >
                {loading ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 设备报修（普通教师未登录） */}
      {reportModalCard && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reportSubmitting) {
              setReportModalCard(null)
              setReportProblem('')
            }
          }}
        >
          <div className="modal modal-compact" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>设备报修</h3>
              <button
                type="button"
                className="close-btn"
                disabled={reportSubmitting}
                onClick={() => {
                  setReportModalCard(null)
                  setReportProblem('')
                }}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="report-device-name">
                设备：{reportModalCard.name || reportModalCard.info || '未命名'}
              </p>
              <div className="form-item">
                <label>出现的问题</label>
                <textarea
                  rows={4}
                  placeholder="请描述故障或损坏情况"
                  value={reportProblem}
                  onChange={(e) => setReportProblem(e.target.value)}
                  disabled={reportSubmitting}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-default"
                disabled={reportSubmitting}
                onClick={() => {
                  setReportModalCard(null)
                  setReportProblem('')
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={reportSubmitting}
                onClick={submitDeviceReport}
              >
                {reportSubmitting ? '上报中…' : '上报'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 登录：PC 仅刷卡；移动端仅密码 */}
      {showLoginModal && (
        <div className="modal-overlay">
          <div className="modal login-modal">
            <div className="modal-header">
              <h3>{isMobile ? '密码登录' : '刷卡登录'}</h3>
              <button
                className="close-btn"
                onClick={() => {
                  setShowLoginModal(false)
                  stopLoginPoll()
                  setLoginMessage('')
                  setLoginUsername('')
                  setLoginPassword('')
                }}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              {!isMobile ? (
                <div className="login-instruction">
                  <div className="login-icon">💳</div>
                  <p>请将卡片靠近读卡器</p>
                  <p className="login-hint-sub">PC 端仅支持刷卡登录</p>
                  {loginUid && <p className="detected-uid">检测到卡片: {loginUid}</p>}
                </div>
              ) : (
                <form className="login-password-form" onSubmit={handlePasswordLogin}>
                  <p className="login-hint-sub">移动端请使用账号密码登录（教师 / 管理员）</p>
                  <div className="form-item">
                    <label>账号</label>
                    <input
                      type="text"
                      autoComplete="username"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="登录账号"
                    />
                  </div>
                  <div className="form-item">
                    <label>密码</label>
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="登录密码"
                    />
                  </div>
                  <button type="submit" className="btn-primary login-submit-btn" disabled={loginSubmitting}>
                    {loginSubmitting ? '登录中…' : '登录'}
                  </button>
                </form>
              )}
              {loginMessage && <p className="login-error">{loginMessage}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App