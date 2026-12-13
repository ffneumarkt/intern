import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const AlertDialog = AlertDialogPrimitive.Root

export function AlertDialogContent({
  className,
  sheet,
  children,
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Content> & { sheet?: boolean }) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay data-slot="alert-overlay" className="fixed inset-0 z-50 bg-black/40" />
      <AlertDialogPrimitive.Content
        data-slot="alert-content"
        data-sheet={sheet ? 'true' : undefined}
        className={cn(
          sheet
            ? 'fixed inset-x-2.5 bottom-[calc(10px+env(safe-area-inset-bottom))] z-50 mx-auto w-auto max-w-[420px] text-foreground outline-none min-[900px]:inset-x-auto min-[900px]:top-1/2 min-[900px]:bottom-auto min-[900px]:left-[calc(50%+110px)] min-[900px]:w-[360px] min-[900px]:-translate-x-1/2 min-[900px]:-translate-y-1/2'
            : 'fixed top-1/2 left-1/2 z-50 grid w-[270px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[14px] bg-background/92 pt-5 text-foreground shadow-2xl backdrop-blur-xl outline-none min-[900px]:left-[calc(50%+110px)]',
          className,
        )}
        {...props}
      >
        {children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  )
}

export function AlertDialogTitle({ className, ...props }: ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return <AlertDialogPrimitive.Title className={cn('px-4 pb-1 text-center text-[17px] font-semibold', className)} {...props} />
}

export function AlertDialogDescription({ className, ...props }: ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return <AlertDialogPrimitive.Description className={cn('text-[13px] text-foreground', className)} {...props} />
}

export const AlertDialogCancel = AlertDialogPrimitive.Cancel
export const AlertDialogAction = AlertDialogPrimitive.Action
