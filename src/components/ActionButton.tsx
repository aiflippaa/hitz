import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { actionButtonVariants, type ActionButtonVariants } from '@/lib/buttonVariants';
import { cn } from '@/lib/utils';

export interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ActionButtonVariants {}

const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(
  ({ className, tone, size, block, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(actionButtonVariants({ tone, size, block }), className)} {...props} />
  ),
);
ActionButton.displayName = 'ActionButton';

export default ActionButton;
