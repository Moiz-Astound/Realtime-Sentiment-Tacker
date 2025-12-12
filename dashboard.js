// Global data store
let sentimentData = null;
let events = [];
let charts = {};

// Load data on page load
document.addEventListener('DOMContentLoaded', async () => {
    await loadData();
    loadEventsFromStorage();
    updateDashboard();
});

// Load sentiment data from JSON
async function loadData() {
    try {
        const response = await fetch('astound_sentiment_data.json');
        sentimentData = await response.json();
        console.log('✓ Loaded sentiment data:', sentimentData.summary);
    } catch (error) {
        console.error('Error loading data:', error);
        alert('Failed to load sentiment data. Make sure astound_sentiment_data.json is in the same folder.');
    }
}

// Update entire dashboard
function updateDashboard() {
    if (!sentimentData) {
        console.error('No sentiment data loaded!');
        return;
    }

    console.log('Updating dashboard with', sentimentData.summary.total_posts, 'posts');
    updateStats();
    createSentimentTimeChart();
    createIssuesChart();
    createSentimentPieChart();
    createRegionChart();
    generateInsights();
    renderEvents();
}

// Update key statistics
function updateStats() {
    const summary = sentimentData.summary;

    document.getElementById('totalPosts').textContent = summary.total_posts.toLocaleString();

    if (summary.sentiment_stats) {
        const avgScore = summary.sentiment_stats.average_score;
        document.getElementById('avgSentiment').textContent = avgScore.toFixed(3);
        document.getElementById('avgSentiment').className = 'stat-value ' +
            (avgScore >= 0.05 ? 'stat-positive' : avgScore <= -0.05 ? 'stat-negative' : 'stat-neutral');

        document.getElementById('positivePosts').textContent =
            summary.sentiment_stats.positive_posts.toLocaleString();
        document.getElementById('negativePosts').textContent =
            summary.sentiment_stats.negative_posts.toLocaleString();
    }
}

// Create sentiment over time chart
function createSentimentTimeChart() {
    const canvas = document.getElementById('sentimentTimeChart');
    const ctx = canvas.getContext('2d');

    // Filter posts with sentiment data and sort by date
    const postsWithSentiment = sentimentData.posts
        .filter(p => p.sentiment && p.date)
        .sort((a, b) => new Date(a.date) - new Date(b.date));

    console.log('Posts with sentiment for chart:', postsWithSentiment.length);

    // Prepare data
    const dates = postsWithSentiment.map(p => new Date(p.date));
    const sentimentScores = postsWithSentiment.map(p => p.sentiment.vader_compound);

    // Calculate 7-day rolling average
    const rollingAvg = calculateRollingAverage(sentimentScores, 7);

    // Create datasets
    const datasets = [
        {
            label: 'Sentiment Score',
            data: dates.map((date, i) => ({ x: date, y: sentimentScores[i] })),
            borderColor: 'rgba(100, 116, 139, 0.5)',
            backgroundColor: 'rgba(100, 116, 139, 0.1)',
            pointRadius: 3,
            pointHoverRadius: 6,
            borderWidth: 1,
        },
        {
            label: '7-Day Average',
            data: dates.map((date, i) => ({ x: date, y: rollingAvg[i] })),
            borderColor: '#3b82f6',
            backgroundColor: 'transparent',
            pointRadius: 0,
            borderWidth: 3,
            tension: 0.4,
        }
    ];

    // Add event markers
    events.forEach(event => {
        const eventData = calculateEventImpact(event);
        if (eventData) {
            datasets.push({
                label: event.name,
                data: [
                    { x: new Date(event.startDate), y: -1 },
                    { x: new Date(event.startDate), y: 1 },
                ],
                borderColor: '#10b981',
                borderWidth: 2,
                borderDash: [5, 5],
                pointRadius: 0,
                fill: false,
            });

            if (event.endDate) {
                datasets.push({
                    label: `${event.name} End`,
                    data: [
                        { x: new Date(event.endDate), y: -1 },
                        { x: new Date(event.endDate), y: 1 },
                    ],
                    borderColor: '#ef4444',
                    borderWidth: 2,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    fill: false,
                });
            }
        }
    });

    // Destroy existing chart
    if (charts.sentimentTime) {
        charts.sentimentTime.destroy();
    }

    // Create chart
    charts.sentimentTime = new Chart(ctx, {
        type: 'line',
        data: { datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'nearest',
                intersect: false,
            },
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        color: '#cbd5e1',
                        filter: (item) => {
                            // Only show main datasets and first event marker in legend
                            return !item.text.includes('End');
                        }
                    }
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#e2e8f0',
                    bodyColor: '#cbd5e1',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: false,
                    callbacks: {
                        title: (items) => {
                            if (items[0]) {
                                const date = new Date(items[0].parsed.x);
                                return date.toLocaleDateString('en-US', {
                                    year: 'numeric',
                                    month: 'short',
                                    day: 'numeric'
                                });
                            }
                            return '';
                        },
                        label: (context) => {
                            if (context.dataset.label.includes('Day Average')) {
                                return `7-Day Avg: ${context.parsed.y.toFixed(3)}`;
                            }
                            return `Sentiment: ${context.parsed.y.toFixed(3)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    type: 'time',
                    time: {
                        unit: 'month',
                        displayFormats: {
                            month: 'MMM yyyy'
                        }
                    },
                    grid: {
                        color: '#334155',
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                y: {
                    min: -1,
                    max: 1,
                    grid: {
                        color: '#334155',
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                }
            }
        }
    });
}

// Create issues bar chart
function createIssuesChart() {
    const canvas = document.getElementById('issuesChart');
    const ctx = canvas.getContext('2d');

    const issueStats = sentimentData.summary.issue_stats || {};
    const issueNames = Object.keys(issueStats).map(k =>
        k.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    );
    const issueCounts = Object.values(issueStats);

    // Destroy existing chart
    if (charts.issues) {
        charts.issues.destroy();
    }

    charts.issues = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: issueNames,
            datasets: [{
                label: 'Number of Posts',
                data: issueCounts,
                backgroundColor: [
                    '#ef4444',
                    '#f97316',
                    '#f59e0b',
                    '#eab308',
                    '#84cc16',
                    '#22c55e',
                    '#10b981',
                ],
                borderColor: '#1e293b',
                borderWidth: 2,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#e2e8f0',
                    bodyColor: '#cbd5e1',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false,
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                y: {
                    grid: {
                        color: '#334155',
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                }
            }
        }
    });
}

// Create sentiment pie chart
function createSentimentPieChart() {
    const canvas = document.getElementById('sentimentPieChart');
    const ctx = canvas.getContext('2d');

    const stats = sentimentData.summary.sentiment_stats || {};
    const data = [
        stats.positive_posts || 0,
        stats.neutral_posts || 0,
        stats.negative_posts || 0,
    ];

    // Destroy existing chart
    if (charts.sentimentPie) {
        charts.sentimentPie.destroy();
    }

    charts.sentimentPie = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Positive', 'Neutral', 'Negative'],
            datasets: [{
                data: data,
                backgroundColor: [
                    '#10b981',
                    '#f59e0b',
                    '#ef4444',
                ],
                borderColor: '#1e293b',
                borderWidth: 3,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#cbd5e1',
                        padding: 20,
                        font: {
                            size: 14
                        }
                    }
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#e2e8f0',
                    bodyColor: '#cbd5e1',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: (context) => {
                            const label = context.label || '';
                            const value = context.parsed || 0;
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${label}: ${value} (${percentage}%)`;
                        }
                    }
                }
            }
        }
    });
}

// Create region sentiment distribution chart (text-based detection)
function createRegionChart() {
    const canvas = document.getElementById('regionChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');

    if (charts.regionChart) {
        charts.regionChart.destroy();
    }

    // Region keyword mapping for text detection
    const regionKeywords = {
        'West Coast': ['california', 'ca', 'bay area', 'san francisco', 'sf', 'los angeles', 'la', 'oakland', 'sacramento', 'san diego', 'west coast', 'pacific'],
        'DC/Maryland': ['dc', 'maryland', 'md', 'washington', 'dmv', 'virginia', 'va', 'arlington', 'alexandria', 'bethesda'],
        'New York': ['new york', 'ny', 'nyc', 'brooklyn', 'queens', 'bronx', 'manhattan', 'staten island', 'long island'],
        'Indiana/Illinois': ['indiana', 'in', 'illinois', 'il', 'chicago', 'indianapolis', 'midwest'],
        'Massachusetts': ['massachusetts', 'ma', 'boston', 'cambridge', 'worcester', 'new england'],
        'Pennsylvania/New Jersey': ['pennsylvania', 'pa', 'new jersey', 'nj', 'philadelphia', 'philly', 'pittsburgh', 'newark', 'jersey'],
        'Texas': ['texas', 'tx', 'houston', 'dallas', 'austin', 'san antonio', 'fort worth']
    };

    // Detect regions from post content
    const regionData = {};

    sentimentData.posts.forEach(post => {
        if (!post.sentiment) return;

        const text = (post.title + ' ' + post.content).toLowerCase();

        // Check each region's keywords
        for (const [region, keywords] of Object.entries(regionKeywords)) {
            const foundKeyword = keywords.some(keyword => {
                const regex = new RegExp('\\b' + keyword + '\\b', 'i');
                return regex.test(text);
            });

            if (foundKeyword) {
                if (!regionData[region]) {
                    regionData[region] = { totalSentiment: 0, count: 0 };
                }
                regionData[region].totalSentiment += post.sentiment.vader_compound;
                regionData[region].count++;
                break; // Only count post once (first matching region)
            }
        }
    });

    // Calculate average sentiment and prepare data
    const labels = [];
    const sentimentScores = [];
    const backgroundColors = [];
    const counts = [];

    // Sort regions by sentiment score (best to worst)
    const sortedRegions = Object.entries(regionData)
        .sort((a, b) => {
            const avgA = a[1].totalSentiment / a[1].count;
            const avgB = b[1].totalSentiment / b[1].count;
            return avgB - avgA;
        });

    sortedRegions.forEach(([region, data]) => {
        const avgSentiment = data.totalSentiment / data.count;
        labels.push(region);
        sentimentScores.push(avgSentiment);
        counts.push(data.count);

        // Color based on sentiment
        if (avgSentiment >= 0.05) {
            backgroundColors.push('#10b981'); // Green - positive
        } else if (avgSentiment >= 0) {
            backgroundColors.push('#fbbf24'); // Yellow - neutral/slightly positive
        } else if (avgSentiment >= -0.05) {
            backgroundColors.push('#f59e0b'); // Orange - slightly negative
        } else {
            backgroundColors.push('#ef4444'); // Red - negative
        }
    });

    // If no region data, show message
    if (labels.length === 0) {
        console.log('No regional mentions detected in Reddit posts');
        ctx.font = '14px Inter';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'center';
        ctx.fillText('No regional mentions detected in posts', canvas.width / 2, canvas.height / 2);
        return;
    }

    charts.regionChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Average Sentiment',
                data: sentimentScores,
                backgroundColor: backgroundColors,
                borderColor: '#1e293b',
                borderWidth: 2
            }]
        },
        options: {
            indexAxis: 'y', // Horizontal bar chart
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#e2e8f0',
                    bodyColor: '#cbd5e1',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: function(context) {
                            const index = context.dataIndex;
                            const sentiment = context.parsed.x.toFixed(3);
                            const count = counts[index];
                            return [
                                `Avg Sentiment: ${sentiment}`,
                                `Posts mentioning region: ${count}`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: {
                    min: -1,
                    max: 1,
                    grid: {
                        color: '#334155'
                    },
                    ticks: {
                        color: '#94a3b8'
                    },
                    title: {
                        display: true,
                        text: 'Average Sentiment Score',
                        color: '#cbd5e1'
                    }
                },
                y: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        font: {
                            size: 12
                        }
                    }
                }
            }
        }
    });
}

// Generate business insights
function generateInsights() {
    const container = document.getElementById('insightsGrid');
    const stats = sentimentData.summary.sentiment_stats || {};
    const issues = sentimentData.summary.issue_stats || {};

    const insights = [];

    // Negative sentiment insight
    const negativePercent = ((stats.negative_posts / sentimentData.summary.total_posts) * 100).toFixed(1);
    if (negativePercent > 40) {
        insights.push({
            title: '🚨 High Negative Sentiment',
            text: `${negativePercent}% of Reddit posts about Astound are negative. This is typical for ISPs on Reddit, but represents significant customer dissatisfaction.`
        });
    }

    // Top issue insight
    const topIssue = Object.entries(issues).sort((a, b) => b[1] - a[1])[0];
    if (topIssue) {
        const issuePercent = ((topIssue[1] / sentimentData.summary.total_posts) * 100).toFixed(1);
        insights.push({
            title: `🔍 Top Complaint: ${topIssue[0].split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}`,
            text: `${topIssue[1]} posts (${issuePercent}%) mention ${topIssue[0].replace('_', ' ')} issues. This is the most frequently discussed problem.`
        });
    }

    // Trend insight
    const recentPosts = sentimentData.posts
        .filter(p => p.sentiment && p.date)
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 30);

    if (recentPosts.length > 0) {
        const recentAvg = recentPosts.reduce((sum, p) => sum + p.sentiment.vader_compound, 0) / recentPosts.length;
        const overallAvg = stats.average_score;
        const trend = recentAvg > overallAvg + 0.05 ? 'improving' :
                      recentAvg < overallAvg - 0.05 ? 'declining' : 'stable';

        const trendEmoji = trend === 'improving' ? '📈' : trend === 'declining' ? '📉' : '➡️';
        insights.push({
            title: `${trendEmoji} Recent Trend`,
            text: `Sentiment over the last 30 posts is ${trend} (${recentAvg.toFixed(3)} vs overall ${overallAvg.toFixed(3)}).`
        });
    }

    // Event insights
    events.forEach(event => {
        const impact = calculateEventImpact(event);
        if (impact) {
            const changeEmoji = impact.change > 0 ? '✅' : impact.change < 0 ? '❌' : '➖';
            insights.push({
                title: `${changeEmoji} Event Impact: ${event.name}`,
                text: `Sentiment ${impact.change > 0 ? 'improved' : 'declined'} by ${Math.abs(impact.change).toFixed(3)} during this period (${impact.postsCount} posts analyzed).`
            });
        }
    });

    // Render insights
    container.innerHTML = insights.length > 0
        ? insights.map(insight => `
            <div class="insight-card">
                <div class="insight-title">${insight.title}</div>
                <div class="insight-text">${insight.text}</div>
            </div>
        `).join('')
        : '<div class="empty-state"><p>No insights available yet.</p></div>';
}

// Event Management Functions
function openEventModal() {
    document.getElementById('eventModal').classList.add('active');
}

function closeEventModal() {
    document.getElementById('eventModal').classList.remove('active');
    document.getElementById('eventForm').reset();
}

function addEvent(e) {
    e.preventDefault();

    const name = document.getElementById('eventName').value;
    const startDate = document.getElementById('eventStartDate').value;
    const endDate = document.getElementById('eventEndDate').value;

    const event = {
        id: Date.now(),
        name,
        startDate,
        endDate,
    };

    events.push(event);
    saveEventsToStorage();
    closeEventModal();
    updateDashboard();
}

function removeEvent(eventId) {
    if (confirm('Are you sure you want to remove this event?')) {
        events = events.filter(e => e.id !== eventId);
        saveEventsToStorage();
        updateDashboard();
    }
}

function renderEvents() {
    const container = document.getElementById('eventList');

    if (events.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📅</div>
                <p>No events added yet. Click "Add Event" to track sentiment changes around specific events.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = events.map(event => {
        const impact = calculateEventImpact(event);
        const impactValue = impact ? impact.change : 0;
        const impactClass = impactValue > 0 ? 'stat-positive' : impactValue < 0 ? 'stat-negative' : 'stat-neutral';
        const impactText = impact ? (impactValue > 0 ? '+' : '') + impactValue.toFixed(3) : 'N/A';
        const postsCount = impact ? impact.postsCount : 0;

        // Get relevant posts for this event
        const relevantPosts = getRelevantPostsForEvent(event);
        const postsHtml = relevantPosts.length > 0 ? `
            <div class="event-posts">
                <div class="event-posts-header">
                    <strong>📝 Relevant Posts (${relevantPosts.length})</strong>
                    <button class="btn-toggle" onclick="toggleEventPosts(${event.id})" id="toggle-${event.id}">Show Posts</button>
                </div>
                <div class="event-posts-list" id="posts-${event.id}" style="display: none;">
                    ${relevantPosts.map(post => `
                        <div class="post-card">
                            <div class="post-header">
                                <div class="post-title">${escapeHtml(post.title)}</div>
                                <div class="post-sentiment ${post.sentiment.vader_compound >= 0 ? 'stat-positive' : 'stat-negative'}">
                                    ${post.sentiment.vader_compound.toFixed(3)}
                                </div>
                            </div>
                            <div class="post-meta">
                                <span>r/${post.subreddit}</span> •
                                <span>${new Date(post.date).toLocaleDateString()}</span> •
                                <span>↑${post.score}</span> •
                                <span>${post.num_comments} comments</span>
                            </div>
                            <div class="post-content">${escapeHtml(post.content.slice(0, 200))}${post.content.length > 200 ? '...' : ''}</div>
                            <div class="post-keywords">
                                ${post.matchedKeywords.map(kw => `<span class="keyword-tag">${kw}</span>`).join('')}
                            </div>
                            <a href="${post.url}" target="_blank" class="post-link">View on Reddit →</a>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : '';

        return `
            <div class="event-item">
                <div class="event-info">
                    <div class="event-name">${event.name}</div>
                    <div class="event-date">
                        ${new Date(event.startDate).toLocaleDateString()} - ${new Date(event.endDate).toLocaleDateString()}
                        ${postsCount > 0 ? `• ${postsCount} posts` : ''}
                    </div>
                </div>
                <div class="event-impact">
                    <div class="impact-value ${impactClass}">${impactText}</div>
                    <div class="impact-label">Sentiment Change</div>
                </div>
                <button class="btn btn-danger" onclick="removeEvent(${event.id})" style="padding: 8px 16px; font-size: 0.875rem;">
                    Remove
                </button>
            </div>
            ${postsHtml}
        `;
    }).join('');
}

// Toggle event posts visibility
function toggleEventPosts(eventId) {
    const postsDiv = document.getElementById(`posts-${eventId}`);
    const toggleBtn = document.getElementById(`toggle-${eventId}`);

    if (postsDiv.style.display === 'none') {
        postsDiv.style.display = 'block';
        toggleBtn.textContent = 'Hide Posts';
    } else {
        postsDiv.style.display = 'none';
        toggleBtn.textContent = 'Show Posts';
    }
}

// Get relevant posts for an event based on keywords and timeframe
function getRelevantPostsForEvent(event) {
    const startDate = new Date(event.startDate);
    const endDate = new Date(event.endDate);

    // Extract keywords from event name
    const eventKeywords = extractKeywords(event.name);

    // Filter posts during event period
    const eventPosts = sentimentData.posts.filter(p => {
        if (!p.sentiment || !p.date) return false;
        const postDate = new Date(p.date);
        return postDate >= startDate && postDate <= endDate;
    });

    // Score posts by relevance
    const scoredPosts = eventPosts.map(post => {
        const fullText = (post.title + ' ' + post.content).toLowerCase();
        let relevanceScore = 0;
        let matchedKeywords = [];

        // Check for keyword matches
        eventKeywords.forEach(keyword => {
            const regex = new RegExp('\\b' + keyword + '\\w*\\b', 'gi');
            const matches = fullText.match(regex);
            if (matches) {
                relevanceScore += matches.length * 2;
                matchedKeywords.push(keyword);
            }
        });

        // Boost score for posts with issues related to event
        if (post.issues) {
            if (eventKeywords.some(kw => ['speed', 'slow', 'fast', 'mbps'].includes(kw)) && post.issues.speed) {
                relevanceScore += 3;
                matchedKeywords.push('speed issue');
            }
            if (eventKeywords.some(kw => ['outage', 'down', 'offline'].includes(kw)) && post.issues.outage) {
                relevanceScore += 3;
                matchedKeywords.push('outage');
            }
            if (eventKeywords.some(kw => ['price', 'billing', 'cost'].includes(kw)) && post.issues.billing) {
                relevanceScore += 3;
                matchedKeywords.push('billing issue');
            }
            if (eventKeywords.some(kw => ['service', 'support', 'customer'].includes(kw)) && post.issues.customer_service) {
                relevanceScore += 3;
                matchedKeywords.push('customer service');
            }
        }

        // Boost highly upvoted posts
        if (post.score > 10) relevanceScore += 1;
        if (post.score > 50) relevanceScore += 2;

        // Boost posts with strong sentiment (very positive or very negative)
        if (Math.abs(post.sentiment.vader_compound) > 0.5) relevanceScore += 2;

        return {
            ...post,
            relevanceScore,
            matchedKeywords: [...new Set(matchedKeywords)]
        };
    });

    // Sort by relevance and return top 10
    return scoredPosts
        .filter(p => p.relevanceScore > 0)
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 10);
}

// Extract keywords from event name
function extractKeywords(eventName) {
    const stopWords = ['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
    const words = eventName.toLowerCase().split(/\s+/);
    return words.filter(word => !stopWords.includes(word) && word.length > 2);
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Calculate event impact on sentiment
function calculateEventImpact(event) {
    const startDate = new Date(event.startDate);
    const endDate = new Date(event.endDate);

    // Get posts during event period
    const eventPosts = sentimentData.posts.filter(p => {
        if (!p.sentiment || !p.date) return false;
        const postDate = new Date(p.date);
        return postDate >= startDate && postDate <= endDate;
    });

    if (eventPosts.length === 0) return null;

    // Calculate average sentiment during event
    const eventAvg = eventPosts.reduce((sum, p) => sum + p.sentiment.vader_compound, 0) / eventPosts.length;

    // Get posts before event (same duration as event)
    const eventDuration = endDate - startDate;
    const beforeStartDate = new Date(startDate.getTime() - eventDuration);

    const beforePosts = sentimentData.posts.filter(p => {
        if (!p.sentiment || !p.date) return false;
        const postDate = new Date(p.date);
        return postDate >= beforeStartDate && postDate < startDate;
    });

    const beforeAvg = beforePosts.length > 0
        ? beforePosts.reduce((sum, p) => sum + p.sentiment.vader_compound, 0) / beforePosts.length
        : sentimentData.summary.sentiment_stats.average_score;

    return {
        eventAvg,
        beforeAvg,
        change: eventAvg - beforeAvg,
        postsCount: eventPosts.length,
    };
}

// Utility: Calculate rolling average
function calculateRollingAverage(data, window) {
    const result = [];
    for (let i = 0; i < data.length; i++) {
        const start = Math.max(0, i - Math.floor(window / 2));
        const end = Math.min(data.length, i + Math.ceil(window / 2));
        const slice = data.slice(start, end);
        const avg = slice.reduce((sum, val) => sum + val, 0) / slice.length;
        result.push(avg);
    }
    return result;
}

// Local storage for events
function saveEventsToStorage() {
    localStorage.setItem('astoundEvents', JSON.stringify(events));
}

function loadEventsFromStorage() {
    const stored = localStorage.getItem('astoundEvents');
    if (stored) {
        events = JSON.parse(stored);
    }
}
