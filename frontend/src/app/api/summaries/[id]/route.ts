import { NextResponse } from 'next/server';
import connectDB from '@/utils/db';
import CaseSummary from '@/models/CaseSummary';
import { verifyToken } from '@/utils/jwt';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const token = request.headers.get('Authorization')?.split(' ')[1];
    if (!token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    await connectDB();
    
    const summary = await CaseSummary.findById(id)
      .populate('author', 'name email');

    if (!summary) {
      return NextResponse.json({ error: 'Summary not found' }, { status: 404 });
    }

    // Increment view count
    await CaseSummary.findByIdAndUpdate(id, {
      $inc: { views: 1 }
    });

    return NextResponse.json(summary);
  } catch (error) {
    console.error('Error fetching summary:', error);
    return NextResponse.json(
      { error: 'Failed to fetch summary' },
      { status: 500 }
    );
  }
}
