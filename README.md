# Bucket List Frontend

[View the Live Demo](https://freddiefujiwara.com/bucket-list-admin/)

This is the frontend application for the Bucket List project. It's a dynamic, tile-based gallery that displays data from a Google Apps Script backend, allowing users to browse, filter, and view details of their bucket list items.

## Features

- **Dynamic Tile Gallery**: Displays bucket list items in a visually appealing, responsive tile layout.
- **Detailed Modal View**: Clicking on a tile opens a modal with more information, including notes, images, and completion status.
- **Category and Age-Based Filtering**: Allows users to filter the bucket list items by category or target age.
- **Responsive Design**: Ensures a seamless experience across various devices, including desktops, tablets, and smartphones.
- **Data-Driven**: Fetches data from a backend API, making the content easy to manage and update.

## Tech Stack

- **Vue 3**: A progressive JavaScript framework for building user interfaces.
- **Vite**: A modern, fast build tool and development server.
- **Vitest**: A native unit testing framework for Vite.
- **JSONP**: Used to fetch data from the Google Apps Script backend to overcome cross-origin issues.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or later)
- [npm](https://www.npmjs.com/)

### Installation

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/your-username/your-repo-name.git
    cd your-repo-name
    ```

2.  **Install dependencies:**
    ```bash
    npm install
    ```

### Running the Development Server

To start the local development server:

```bash
npm run dev
```

The application will be available at `http://localhost:5173`.

## Configuration

### Data Source

The application fetches data from a JSONP endpoint. You can configure the data source URL by setting the `VITE_DATA_URL` environment variable.

For example, to run the development server with a custom data source:

```bash
VITE_DATA_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec" npm run dev
```

**Note:** The `callback` parameter should not be included in the URL.

## Development

### Running Tests

This project uses Vitest for unit testing. To run the tests:

```bash
npm test
```

This command will execute all unit tests and display a coverage report.

## WebMCP Tools for AI Agents

The app registers [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools so an AI agent in the browser can read and edit the bucket list without clicking through the page (`src/webmcp.js`, `src/webmcpTools.js`). WebMCP is a Chrome origin trial: it needs the Chrome flag or an origin-trial token, and in other browsers nothing changes.

Read tools use the items already loaded after sign-in and never write anything:

| Tool | Returns |
| --- | --- |
| `get_bucket_list_summary` | Total, completed, in-progress and not-completed counts, plus counts per category and target age |
| `list_bucket_list_items` | Items in page order, filtered by category, target age, status or text, with paging (limit 20, max 100) |
| `get_bucket_list_item` | One item by id: note, progress, next action, completion date and image link |

Write tools do what the editor does, with the same `add_item` / `update_item` / `delete_item` actions:

| Tool | Does |
| --- | --- |
| `add_bucket_list_item` | Adds an item: title, category, target age (40–100), note, next action, progress, image link, status, completed and completion date |
| `update_bucket_list_item` | Changes the given fields of one item; fields left out stay as they are |
| `delete_bucket_list_item` | Deletes one item. It cannot be undone, so it needs `confirm: true` (the page asks too) and is marked `destructiveHint` |

The write tools work only while the page is signed in (Google or a share link). Right before each request, and again when it returns, a tool checks that the page's session is still the one saved on this device. After a sign-out, a switch to another share link or an expired session, the tool writes nothing and returns `{ "error": "..." }`, and a result that comes back late is neither returned nor shown. After a change the page reloads the list, as it does after saving in the editor. The bucket list is also published as a public blog article, so the tool descriptions say that a change may become visible to other people. Issuing or revoking the temporary access link stays on the page only.

## Deployment

This project is configured for deployment to GitHub Pages.

1.  **Build for Production**: If you are deploying to a subdirectory (e.g., `https://username.github.io/repo-name/`), set the `VITE_BASE` environment variable to your repository name.

    ```bash
    VITE_BASE="/your-repo-name/" npm run build
    ```

2.  **Deploy to GitHub Pages**: The following command will build the project and push the `dist` directory to the `gh-pages` branch.

    ```bash
    npm run deploy
    ```

## Relationship with the Backend

This frontend application is designed to work with the [Bucket List API](https://github.com/freddiefujiwara/bucket-list-gas/tree/main), a serverless backend built with Google Apps Script. The frontend fetches data from the API and displays it to the user.

This separation of concerns allows for independent development, testing, and deployment of the frontend and backend.
