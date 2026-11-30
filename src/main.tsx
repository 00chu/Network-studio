import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import '@xyflow/react/dist/style.css'
import './styles.css'
import { Studio } from './features/Studio'

function Guide() {
  return <main className="guide">
    <Link to="/">← 작업 공간</Link>
    <h1>사용 안내</h1>
    <ol>
      <li>라이브러리의 장비를 끌어오거나 눌러 추가합니다.</li>
      <li>장비의 연결점을 끌거나 연결 모드에서 두 장비를 차례로 선택합니다.</li>
      <li>속성 패널에서 장비와 연결을 편집하고 요청 설정에서 메시지를 입력합니다.</li>
      <li>실행 후 이벤트 로그와 데이터 검사에서 가상 통신 결과를 확인합니다.</li>
      <li>프로젝트 메뉴에서 JSON을 저장하거나 구조도를 PNG 또는 SVG로 내보냅니다.</li>
    </ol>
    <p>휴대폰과 태블릿에서는 캔버스, 장비, 속성, 분석 탭으로 화면을 전환할 수 있습니다.</p>
  </main>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><HashRouter><Routes>
    <Route path="/" element={<Studio />} />
    <Route path="/guide" element={<Guide />} />
    <Route path="*" element={<main className="guide"><h1>페이지를 찾을 수 없습니다</h1><Link to="/">작업 공간으로 돌아가기</Link></main>} />
  </Routes></HashRouter></StrictMode>,
)
