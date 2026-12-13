import { Children, createContext, isValidElement, useContext, type ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const SegmentContext = createContext<string | undefined>(undefined)

// An iOS segmented control: one of a few views, with a sliding pill thumb behind the selected tab.
export function Segment({ value, className, children, ...props }: ComponentProps<'div'> & { value: string }) {
  const items = Children.toArray(children).filter(isValidElement)
  const count = items.length
  const activeIndex = items.findIndex((child) => (child.props as { value?: string }).value === value)
  return (
    <SegmentContext.Provider value={value}>
      <div
        role="tablist"
        data-slot="segment"
        className={cn('relative grid auto-cols-fr grid-flow-col rounded-[9px] bg-fill p-0.5', className)}
        {...props}
      >
        {count > 0 && activeIndex >= 0 && (
          <span
            aria-hidden="true"
            data-slot="segment-thumb"
            className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 rounded-[7px] bg-background shadow-[0_3px_8px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.04)] transition-transform duration-250 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none dark:bg-[#48484a]"
            style={{
              width: `calc((100% - 4px) / ${count})`,
              transform: `translateX(${activeIndex * 100}%)`,
            }}
          />
        )}
        {children}
      </div>
    </SegmentContext.Provider>
  )
}

export function SegmentButton({ value, className, ...props }: ComponentProps<'button'> & { value: string }) {
  const selected = useContext(SegmentContext) === value
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      data-slot="segment-button"
      className={cn(
        'relative z-10 h-8 rounded-[7px] px-2 text-[13px] font-medium text-foreground outline-offset-2 transition-opacity active:opacity-60 focus-visible:outline-2 focus-visible:outline-primary',
        selected && 'font-semibold dark:text-white',
        className,
      )}
      {...props}
    />
  )
}
