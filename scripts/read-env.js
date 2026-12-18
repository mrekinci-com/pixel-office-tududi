// Machine-readable settings for PowerShell 5.1 (avoid native -e quote handling).
const fs = require('fs');
const path = require('path');
console.log(
    JSON.stringify(
        require('dotenv').parse(
            fs.readFileSync(path.resolve(__dirname, '../.env'))
        )
    )
);
