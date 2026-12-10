import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileCard } from './FileCard';

describe('FileCard', () => {
  it('shows the name, size, and content type', () => {
    render(
      <FileCard name="plan.pdf" size={1434} contentType="application/pdf" />,
    );

    expect(screen.getByText('plan.pdf')).toHaveAttribute('title', 'plan.pdf');
    expect(screen.getByText('1.4 KB · application/pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('removes the file', () => {
    const onRemove = vi.fn();
    render(
      <FileCard
        name="cat.png"
        size={10}
        contentType="image/png"
        previewUrl="blob:cat"
        onRemove={onRemove}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove cat.png' }));

    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('disables removal', () => {
    render(
      <FileCard
        name="cat.png"
        size={10}
        contentType="image/png"
        onRemove={vi.fn()}
        disabled
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Remove cat.png' }),
    ).toBeDisabled();
  });

  it('links to a download', () => {
    render(
      <FileCard
        name="plan.pdf"
        size={10}
        contentType="application/pdf"
        href="https://files.example/plan"
      />,
    );

    const link = screen.getByRole('link', { name: 'plan.pdf' });
    expect(link).toHaveAttribute('href', 'https://files.example/plan');
    expect(link).toHaveAttribute('download', 'plan.pdf');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('falls back when the type is unknown', () => {
    render(<FileCard name="notes" size={0} contentType="" />);

    expect(screen.getByText('0 B · Unknown type')).toBeInTheDocument();
  });
});
