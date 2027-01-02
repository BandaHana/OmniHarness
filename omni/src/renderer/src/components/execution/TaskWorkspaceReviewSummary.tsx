import type { TaskWorkspaceReview } from '@shared/execution'
import { useT } from '../../lib/i18n'

/** The evidence describes Git coverage, not which actor made a change. */
export function TaskWorkspaceReviewSummary({ review }: { review: TaskWorkspaceReview }) {
  const t = useT()
  const evidence = review.evidence
  const paths = evidence?.unpreviewedPaths ?? []
  return <>
    <div className="text-xs text-muted">
      {evidence?.comparison === 'task-base'
        ? t('Git workspace changes against the task base.', '相对于任务基线提交的 Git 工作区变更。')
        : evidence?.comparison === 'current-head'
          ? t('Current Git changes against HEAD, not the task baseline.', '当前相对于 HEAD 的 Git 变更（非任务基线）。')
          : evidence?.comparison === 'empty-tree'
            ? t('Current unborn Git workspace compared with the empty tree, not the task baseline.', '当前未提交 Git 仓库相对于空树的变更（非任务基线）。')
            : t('Task baseline comparison unavailable.', '无法获取任务基线对比。')}
      {' '}
      {t(
        'Other changes may predate or occur outside the task. Ignored files are not included.',
        '其他变更可能早于任务或发生在任务之外；不包含被 Git 忽略的文件。'
      )}
    </div>
    {evidence?.status === 'not-git' ? <p>{t('This task workspace is not a Git repository.', '该任务工作区不是 Git 仓库。')}</p>
      : evidence?.status === 'unavailable' ? <p role="status">{t('Task workspace is unavailable.', '任务工作区暂不可用。')}</p>
      : <>
        {(!evidence || evidence.status !== 'complete') && (
          <p role="status">{t('Workspace review evidence is incomplete or unknown. No clean-workspace conclusion can be drawn.', '工作区检查证据不完整或未知，无法得出“工作区干净”的结论。')}</p>
        )}
        {evidence?.status === 'complete' && review.diffs.length === 0 && paths.length === 0 && (
          <p>{t('No Git changes in this task workspace relative to the task base.', '相对于任务基线，该工作区暂无 Git 变更。')}</p>
        )}
        {review.diffs.length > 0 && <p>{review.diffs.length} {t('text preview(s) available.', '个文本预览可用。')}</p>}
        {paths.length > 0 && <div>
          <p>{t(`Git changes without a text preview (${paths.length}):`, `无文本预览的 Git 变更（${paths.length}）：`)}</p>
          <ul className="break-all font-mono text-xs">
            {paths.map(path => <li key={path}>{path} · {t('task attribution unknown', '任务归因未知')}</li>)}
          </ul>
        </div>}
      </>}
  </>
}
