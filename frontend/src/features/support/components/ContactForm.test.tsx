import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

import { ContactForm } from './ContactForm';

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ContactForm />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ContactForm', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('checks a guest gives a name, phone, topic and message', async () => {
    const post = vi.spyOn(http, 'post');
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText('Enter your name')).toBeInTheDocument();
    expect(screen.getByText('Phone number is required')).toBeInTheDocument();
    expect(screen.getByText('Choose what your enquiry is about')).toBeInTheDocument();
    expect(screen.getByText('Type your question')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends a guest enquiry to the support inbox and thanks them', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue({
      conversation: { id: 'c1', phone: '+91 98765 43210' },
      messages: [],
      token: 'secret',
    });
    renderForm();
    await userEvent.type(screen.getByLabelText('Your name'), 'Ravi Kumar');
    await userEvent.type(screen.getByLabelText('Mobile number'), '+91 98765 43210');
    await userEvent.selectOptions(screen.getByLabelText('What is this about?'), 'Doctor appointment');
    await userEvent.type(screen.getByLabelText('Your message'), 'Please call me back');
    await userEvent.click(screen.getByRole('button', { name: /send message/i }));

    expect(await screen.findByText(/we have your message/i)).toBeInTheDocument();
    expect(screen.getByText(/on \+91 98765 43210/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/support/conversations', {
      source: 'contact_form',
      topic: 'appointment',
      name: 'Ravi Kumar',
      phone: '+91 98765 43210',
      message: 'Please call me back',
    });
    // The reply can then be followed in the chat on this device.
    expect(JSON.parse(localStorage.getItem('sai-support-chat') ?? '{}')).toEqual({
      id: 'c1',
      token: 'secret',
    });
  });
});
