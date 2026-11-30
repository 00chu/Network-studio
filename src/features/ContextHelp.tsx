import { useId, useRef } from 'react'
import { QuestionIcon } from '@phosphor-icons/react'

const topics = {
  request: {
    title: '요청 생성기 도움말',
    steps: [
      ['출발 장비와 목적지 장비를 선택합니다.', '예상 경로에서 중간 장비를 확인하고, 캔버스에서 경로 보기로 해당 연결을 확대합니다. 경로가 없으면 장비의 활성 상태와 연결 방향을 확인하세요.'],
      ['메시지 본문을 작성합니다.', '연결의 요청 형식이 JSON이면 {"path":"/health"}처럼 유효한 JSON을 입력합니다.'],
      ['상단의 실행을 누릅니다.', '최근 실행에서 수신한 경로에 장비별 도착 시각이 표시됩니다. 요청·응답 연결에서는 장비의 응답 규칙이 응답을 만들며, 응답 제한 시간이 지나면 로그에 시간 초과가 표시됩니다.'],
    ],
  },
  analysis: {
    title: '시뮬레이션 분석 도움말',
    steps: [
      ['Event Log에서 어디까지 진행됐는지 확인합니다.', '전송, 수신, 규칙, 오류가 가상 시간 순서로 기록됩니다. 검색창에 장비 이름이나 이벤트 종류를 입력해 좁힐 수 있습니다.'],
      ['이벤트 이름을 눌러 데이터를 봅니다.', '데이터 검사에서 해당 이벤트의 본문과 오류 원인을 확인합니다. 규칙이 본문을 바꾼 경우에는 수신 데이터와 규칙 적용 후 데이터가 함께 표시됩니다.'],
      ['타임라인에서 전체 흐름을 확인합니다.', '요청과 응답의 순서를 한눈에 보고 Mermaid 시퀀스로 저장할 수 있습니다. 장비 상태 탭에서는 실행 중 규칙으로 바뀐 상태를 확인합니다.'],
    ],
  },
}

export function ContextHelp({ topic }: { topic: keyof typeof topics }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const { title, steps } = topics[topic]

  return <>
    <button ref={trigger} type="button" className="icon-button context-help-button" aria-haspopup="dialog"
      aria-label={title} title={title} onClick={() => dialog.current?.showModal()}>
      <QuestionIcon size={18} aria-hidden="true" />
    </button>
    <dialog ref={dialog} className="help-dialog" aria-labelledby={titleId}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <header className="help-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={() => dialog.current?.close()}>닫기</button>
      </header>
      <ol>
        {steps.map(([heading, content]) => <li key={heading}><strong>{heading}</strong><p>{content}</p></li>)}
      </ol>
    </dialog>
  </>
}
