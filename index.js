const express = require('express');
const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

// =====================================================================
// 📁 1. Config Manager (Handles saving/loading user preferences & API Key)
// =====================================================================
class ConfigManager {
    constructor(configPath) {
        this.configPath = configPath;
        this.defaultConfig = {
            apiKey: '', // YouTube API Key stored here instead of .env
            searchQuery: 'best AI tools for business',
            pagesToFetch: 5,
            minSubscribers: 5000,
            maxSubscribers: 50000,
            startPageToken: ''
        };
    }

    load() {
        if (fs.existsSync(this.configPath)) {
            try {
                const rawData = fs.readFileSync(this.configPath, 'utf8');
                return { ...this.defaultConfig, ...JSON.parse(rawData) };
            } catch (err) {
                console.error("⚠️ Error reading config file. Using defaults.");
            }
        }
        return this.defaultConfig;
    }

    save(config) {
        try {
            fs.writeFileSync(this.configPath, JSON.stringify(config, null, 4), 'utf8');
        } catch (err) {
            console.error("⚠️ Error saving config file:", err);
        }
    }
}

// =====================================================================
// 🧠 2. History Manager (Prevents scraping duplicate channels)
// =====================================================================
class HistoryManager {
    constructor(historyPath) {
        this.historyPath = historyPath;
        // Using a Set for O(1) fast lookups
        this.scrapedChannels = new Set(this.load());
    }

    load() {
        if (fs.existsSync(this.historyPath)) {
            try {
                const rawData = fs.readFileSync(this.historyPath, 'utf8');
                return JSON.parse(rawData);
            } catch (err) {
                console.error("⚠️ Error reading history file. Starting fresh.");
            }
        }
        return [];
    }

    save() {
        try {
            fs.writeFileSync(this.historyPath, JSON.stringify(Array.from(this.scrapedChannels), null, 2), 'utf8');
        } catch (err) {
            console.error("⚠️ Error saving history file:", err);
        }
    }

    has(channelId) {
        return this.scrapedChannels.has(channelId);
    }

    add(channelId) {
        this.scrapedChannels.add(channelId);
    }
}

// =====================================================================
// 🤖 3. Scraper Engine (Core YouTube API Logic)
// =====================================================================
class YouTubeScraper {
    constructor(config, historyManager) {
        this.config = config;
        this.history = historyManager;
        
        // Initialize YouTube API client with the token from config
        this.youtube = google.youtube({
            version: 'v3',
            auth: this.config.apiKey
        });
        
        this.EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    extractEmails(text) {
        if (!text) return [];
        const matches = text.match(this.EMAIL_REGEX);
        return matches ? [...new Set(matches)] : [];
    }

    generateFilename() {
        const date = new Date();
        const timestamp = date.toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
        return `youtube_leads_${timestamp}.csv`;
    }

    saveToCSV(dataArray, filename) {
        if (dataArray.length === 0) return;
        
        const headers = ['Channel_Title', 'Channel_URL', 'Subscribers', 'Email', 'Description_Snippet'];
        
        const rows = dataArray.map(item => {
            const safeTitle = `"${item.Title.replace(/"/g, '""')}"`;
            const safeDesc = `"${item.DescriptionSnippet.replace(/"/g, '""').replace(/\n/g, ' ')}"`;
            return `${safeTitle},${item.URL},${item.Subscribers},${item.Email},${safeDesc}`;
        });

        const csvContent = headers.join(',') + '\n' + rows.join('\n');
        fs.writeFileSync(filename, csvContent, 'utf8');
    }

    async searchChannels(pageToken = '') {
        try {
            const response = await this.youtube.search.list({
                part: 'snippet',
                q: this.config.searchQuery,
                type: 'channel',
                maxResults: 50,
                pageToken: pageToken
            });

            return {
                channels: response.data.items.map(item => item.snippet.channelId),
                nextPageToken: response.data.nextPageToken
            };
        } catch (error) {
            console.error('❌ Error searching YouTube (Check your API Key):', error.message);
            return { channels: [], nextPageToken: null };
        }
    }

    async processChannel(channelId) {
        try {
            const response = await this.youtube.channels.list({
                part: 'snippet,statistics',
                id: channelId
            });

            if (!response.data.items || response.data.items.length === 0) return null;

            const channel = response.data.items[0];
            const subCount = parseInt(channel.statistics.subscriberCount) || 0;
            const description = channel.snippet.description || '';

            if (subCount < this.config.minSubscribers || subCount > this.config.maxSubscribers) {
                return null;
            }

            let foundEmail = null;
            const emailsInDesc = this.extractEmails(description);
            if (emailsInDesc.length > 0) {
                foundEmail = emailsInDesc[0];
            }

            return {
                Title: channel.snippet.title,
                URL: `https://www.youtube.com/channel/${channelId}`,
                Subscribers: subCount,
                Email: foundEmail || 'NOT_FOUND',
                DescriptionSnippet: description.substring(0, 100) + '...'
            };

        } catch (error) {
            console.log(`   ❌ API Error for ${channelId}:`, error.message);
            return null;
        }
    }

    async run() {
        if (!this.config.apiKey) {
            console.error("\n❌ [ERROR] Missing YouTube API Key. Please configure it in the Web UI.");
            return;
        }

        console.log(`\n🚀 Starting YouTube Lead Scraper...`);
        console.log(`🔍 Query: "${this.config.searchQuery}"`);
        console.log(`⚙️ Config: ${this.config.minSubscribers} - ${this.config.maxSubscribers} Subs\n`);

        let allChannelIds = [];
        let currentPageToken = this.config.startPageToken;

        // Stage 1: Fetch Channel IDs
        for (let i = 0; i < this.config.pagesToFetch; i++) {
            console.log(`📡 Fetching Search Page ${i + 1}...`);
            const result = await this.searchChannels(currentPageToken);
            allChannelIds.push(...result.channels);
            
            currentPageToken = result.nextPageToken;
            if (!currentPageToken) {
                console.log(`   ⚠️ Reached the end of Google Search results.`);
                break; 
            }
            await this.delay(1000); 
        }

        const uniqueChannelIds = [...new Set(allChannelIds)];
        console.log(`🎯 Found ${uniqueChannelIds.length} unique channels from search.\n`);

        const validLeads = [];
        let skippedDuplicateCount = 0;

        // Stage 2: Filter and Process Channels
        for (let index = 0; index < uniqueChannelIds.length; index++) {
            const channelId = uniqueChannelIds[index];
            process.stdout.write(`[${index + 1}/${uniqueChannelIds.length}] Analyzing ${channelId}... `);

            // Memory Check
            if (this.history.has(channelId)) {
                console.log(`⏭️ Skipped (Already processed in previous runs)`);
                skippedDuplicateCount++;
                continue;
            }

            const channelData = await this.processChannel(channelId);
            
            // Add to history to prevent future duplicates
            this.history.add(channelId);
            
            if (channelData) {
                console.log(`✅ Qualified! (${channelData.Subscribers} subs)`);
                validLeads.push(channelData);
            } else {
                console.log(`❌ Rejected (Doesn't fit criteria)`);
            }

            await this.delay(500); 
        }

        // Stage 3: Save History and Export CSV
        this.history.save(); 

        if (validLeads.length > 0) {
            const csvFilename = this.generateFilename();
            this.saveToCSV(validLeads, csvFilename);
            
            console.log(`\n======================================================`);
            console.log(`🎉 SUCCESS! Run Summary:`);
            console.log(`======================================================`);
            console.log(`   🔸 Total Checked: ${uniqueChannelIds.length}`);
            console.log(`   🔸 Skipped (Duplicates): ${skippedDuplicateCount}`);
            console.log(`   🔸 New Qualified Leads: ${validLeads.length}`);
            console.log(`   📄 File Saved: ${csvFilename}`);
            
            if(currentPageToken) {
                 console.log(`\n   ⏭️ NEXT PAGE TOKEN: '${currentPageToken}'`);
                 console.log(`   (You can use this token in the UI next time to continue)`);
            }
            console.log(`======================================================\n`);
        } else {
            console.log(`\n⚠️ No new valid leads found in this batch.`);
            if(currentPageToken) console.log(`⏭️ Next Page Token: '${currentPageToken}'`);
        }
    }
}

// =====================================================================
// 🌐 4. Web UI Server (Express application)
// =====================================================================
class UIServer {
    constructor(port) {
        this.port = port;
        this.app = express();
        
        // Ensure path resolves correctly in all environments
        this.configManager = new ConfigManager(path.join(__dirname, 'config.json'));
        this.historyManager = new HistoryManager(path.join(__dirname, 'history.json'));
        
        this.setupRoutes();
    }

    setupRoutes() {
        this.app.use(express.urlencoded({ extended: true }));

        this.app.get('/', (req, res) => {
            const config = this.configManager.load();
            const memoryCount = this.historyManager.scrapedChannels.size;
            
            res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <title>YouTube Lead Scraper UI</title>
                <style>
                    body { font-family: 'Segoe UI', system-ui, sans-serif; background-color: #f3f4f6; margin: 0; padding: 40px 20px; color: #1f2937; }
                    .container { max-width: 650px; margin: auto; background: white; padding: 30px 40px; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); }
                    h2 { text-align: center; color: #ef4444; margin-bottom: 25px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 10px; }
                    .memory-badge { background: #e0e7ff; color: #4338ca; padding: 12px; border-radius: 8px; font-size: 14px; margin-bottom: 25px; border: 1px solid #c7d2fe; display: flex; align-items: center; gap: 8px;}
                    .form-group { margin-bottom: 20px; }
                    label { display: block; font-weight: 600; font-size: 14px; color: #374151; margin-bottom: 6px; }
                    input { width: 100%; padding: 12px; border: 1px solid #d1d5db; border-radius: 8px; box-sizing: border-box; font-size: 14px; transition: border-color 0.2s; }
                    input:focus { border-color: #ef4444; outline: none; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.2); }
                    .row { display: flex; gap: 15px; }
                    .row .form-group { flex: 1; }
                    button { width: 100%; padding: 14px; background: #ef4444; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 16px; font-weight: bold; transition: background 0.3s; margin-top: 10px;}
                    button:hover { background: #dc2626; }
                    .hint { font-size: 12px; color: #6b7280; margin-top: 6px; display: block; }
                    .api-key-box { background: #fff1f2; padding: 15px; border-radius: 8px; border: 1px dashed #fecdd3; margin-bottom: 25px;}
                </style>
            </head>
            <body>
                <div class="container">
                    <h2>▶️ YouTube Lead Scraper</h2>
                    
                    <div class="memory-badge">
                        🧠 <strong>Smart Memory Active:</strong> ${memoryCount} channels are saved in history to prevent duplicate scraping.
                    </div>

                    <form action="/start" method="POST">
                        
                        <div class="api-key-box">
                            <div class="form-group" style="margin-bottom: 0;">
                                <label>🔑 YouTube API Key:</label>
                                <input type="password" name="apiKey" value="${config.apiKey}" required placeholder="AIzaSyA...">
                                <span class="hint">Your Google Cloud Platform API Key. It will be saved locally.</span>
                            </div>
                        </div>

                        <div class="form-group">
                            <label>Search Query:</label>
                            <input type="text" name="searchQuery" value="${config.searchQuery}" required placeholder="e.g., best AI tools for business">
                            <span class="hint">The keyword to search for channels.</span>
                        </div>

                        <div class="row">
                            <div class="form-group">
                                <label>Min Subscribers:</label>
                                <input type="number" name="minSubscribers" value="${config.minSubscribers}" min="0">
                            </div>
                            <div class="form-group">
                                <label>Max Subscribers:</label>
                                <input type="number" name="maxSubscribers" value="${config.maxSubscribers}" min="0">
                            </div>
                        </div>

                        <div class="row">
                            <div class="form-group">
                                <label>Pages to Fetch:</label>
                                <input type="number" name="pagesToFetch" value="${config.pagesToFetch}" min="1" max="10" required>
                                <span class="hint">50 channels per page.</span>
                            </div>
                            <div class="form-group">
                                <label>Start Page Token (Optional):</label>
                                <input type="text" name="startPageToken" value="${config.startPageToken}" placeholder="e.g., CDIQAA">
                                <span class="hint">To resume from a previous run.</span>
                            </div>
                        </div>

                        <button type="submit">🚀 Save Config & Start Scraper</button>
                    </form>
                </div>
            </body>
            </html>
            `);
        });

        this.app.post('/start', (req, res) => {
            const newConfig = {
                apiKey: req.body.apiKey.trim(),
                searchQuery: req.body.searchQuery.trim(),
                pagesToFetch: parseInt(req.body.pagesToFetch),
                minSubscribers: parseInt(req.body.minSubscribers),
                maxSubscribers: parseInt(req.body.maxSubscribers),
                startPageToken: req.body.startPageToken.trim()
            };

            // Save settings (including API key) for next time
            this.configManager.save(newConfig);

            res.send(`
                <div style="font-family: 'Segoe UI', sans-serif; text-align: center; margin-top: 80px; background: #fff1f2; padding: 40px; border-radius: 12px; max-width: 500px; margin-left: auto; margin-right: auto; border: 1px solid #fecdd3;">
                    <h2 style="color: #e11d48; margin-top: 0;">✅ Task Queued Successfully!</h2>
                    <p style="color: #374151; font-size: 16px;">The YouTube scraper is now running in the background.</p>
                    <p style="font-size: 14px; color: #6b7280;">Please check your terminal to monitor the real-time progress. You can safely close this browser window.</p>
                </div>
            `);

            // Start Scraping asynchronously
            const scraper = new YouTubeScraper(newConfig, this.historyManager);
            scraper.run();
        });
    }

    start() {
        this.app.listen(this.port, () => {
            const url = `http://localhost:${this.port}`;
            console.log(`\n======================================================`);
            console.log(`🌐 YouTube UI Server is successfully running!`);
            console.log(`👉 Web Interface available at: ${url}`);
            console.log(`======================================================\n`);
            
            // Auto-open browser using native OS commands
            const startCommand = process.platform === 'win32' ? 'start' : process.platform === 'darwin' ? 'open' : 'xdg-open';
            exec(`${startCommand} ${url}`);
        });
    }
}

// =====================================================================
// 🚀 Application Entry Point
// =====================================================================
const PORT = process.env.PORT || 3000;
const server = new UIServer(PORT);
server.start();