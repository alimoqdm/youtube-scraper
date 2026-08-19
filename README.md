# 🚀 YouTube Lead Scraper

A powerful, open-source Node.js tool designed to extract YouTube channel information and find business leads (emails, channel links, subscriber counts, etc.). 
It features a user-friendly Web UI, completely eliminating the need to manually edit configuration or `.env` files.

## ✨ Key Features

- 🌐 **Web UI:** Configure and run the scraper directly from a simple web interface.
- 🧠 **Smart Memory:** Automatically saves processed channels in `history.json` to prevent redundant scraping and save API quota in future runs.
- 🎯 **Precise Filters:** Filter channels based on minimum and maximum subscriber counts to find your exact target audience.
- 📧 **Auto Email Extraction:** Smartly scans channel descriptions to extract publicly available email addresses.
- 📊 **Clean CSV Output:** Generates structured CSV files that are instantly ready to be imported into Google Sheets or Microsoft Excel.
- 🔑 **Easy API Key Management:** Input your API key securely through the UI (it gets saved locally).

---

## ⚙️ Prerequisites & Getting the API Key

To run this project on your machine, you will need **Node.js (Version 14 or higher)** and a **YouTube API Key**. 

**How to get a free YouTube API Key:**
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Sign in with your Google account and click on **Select a project** (top left) -> **New Project**. Name it and click **Create**.
3. Once the project is created, make sure it is selected.
4. From the left sidebar, navigate to **APIs & Services** > **Library**.
5. Search for **"YouTube Data API v3"**, click on it, and hit the **Enable** button.
6. After enabling, go to **APIs & Services** > **Credentials** from the left sidebar.
7. Click on **+ CREATE CREDENTIALS** at the top and select **API Key**.
8. A window will pop up with your new API Key. Copy this key; you will need it for the scraper's Web UI.

---

## 🛠️ Installation & Setup

1. Clone the repository:
   git clone https://github.com/alimoqdm/youtube-scraper.git
   cd youtube-scraper

2. Install the required dependencies:
   npm install

3. Run the application:
   node index.js

*(Upon running the command, your default web browser will automatically open the UI at http://localhost:3000)*

---

## 📖 How to Use

1. Once the web interface opens, paste your **YouTube API Key** into the designated field.
2. Type in your desired search query (e.g., `best AI tools for business`).
3. Set the number of pages you want to fetch and define your subscriber limits.
4. Click the **"Save Config & Start Scraper"** button.
5. **IMPORTANT:** After clicking start, return to your **System Terminal (Console)** to view the live scraping process and logs!

---

## 🔄 Fetching More Pages (Crucial Step)

The YouTube API is limited to returning 50 results per request. If you want to dig deeper and find more results for the exact same keyword, you must use the **Pagination Token** system:

1. When the scraper successfully finishes a run, look at the bottom of your **Terminal** logs. You will see a message like this:
   `⏭️ NEXT PAGE TOKEN: 'CDIQAA'`
2. **Copy** this exact token (e.g., `CDIQAA`).
3. The next time you run the script (`node index.js`), paste this token into the **"Start Page Token (Optional)"** field in the Web UI.
4. The scraper will now resume its search exactly where it left off, discovering entirely new channels for you!

---

## 📁 Output Files

- **CSV Files:** After every successful run, a file named like `youtube_leads_2023-10-25_14-30-00.csv` will be generated in the root directory.
- **`config.json`:** Stores your UI preferences and API key so you don't have to re-enter them.
- **`history.json`:** A database of all previously scraped channel IDs to ensure you never scrape the same channel twice.

*(Note: Ensure that `*.csv`, `config.json`, and `history.json` are added to your `.gitignore` file so you do not accidentally publish your private API key or lead data to GitHub.)*