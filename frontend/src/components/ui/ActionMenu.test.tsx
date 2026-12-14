import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Ban, CalendarClock } from 'lucide-react';
import { expect, it, vi } from 'vitest';

import { ActionMenu } from './ActionMenu';

it('runs an action, explains a blocked one, and works by keyboard', async () => {
  const move = vi.fn();
  const cancel = vi.fn();
  render(
    <ActionMenu
      label="More actions"
      items={[
        { label: 'Reschedule', icon: CalendarClock, onSelect: move },
        {
          label: 'No-show',
          icon: Ban,
          onSelect: cancel,
          blockedReason: 'Available after the appointment time',
        },
      ]}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'More actions' });

  await userEvent.click(trigger);
  expect(screen.getByRole('menuitem', { name: 'Reschedule' })).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByText('Available after the appointment time')).toBeInTheDocument();
  expect(cancel).not.toHaveBeenCalled();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();

  await userEvent.click(trigger);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Reschedule' }));
  expect(move).toHaveBeenCalledOnce();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
