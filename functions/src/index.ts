
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest } from "firebase-functions/v2/https";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import axios from "axios";
import { JSDOM } from "jsdom";

const app = getApps()[0] ?? initializeApp();
const db = getFirestore(app);
const cronSecret = defineSecret("CRON_SECRET_TOKEN");

// --- Shared Logic ---

interface ProductMetadata {
    price: number | null;
    specs: Record<string, string>;
    warranty: string | null;
}

async function fetchProductDetails(url: string): Promise<ProductMetadata> {
    try {
        const { data } = await axios.get(url, {
            headers: {
                "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
            },
        });
        const { window } = new JSDOM(data, { contentType: "text/html" });
        const document = window.document;

        let price: number | null = null;
        const specs: Record<string, string> = {};
        let warranty: string | null = null;

        // --- 0. VTEX STATE STRATEGY (Best for SPA hydration) ---
        const startMarker = '<template data-type="json" data-varname="__STATE__">';
        const endMarker = '</template>';
        const content = data; // axios response data
        const startIndex = content.indexOf(startMarker);

        if (startIndex !== -1) {
            const contentStart = startIndex + startMarker.length;
            const endIndex = content.indexOf(endMarker, contentStart);
            if (endIndex !== -1) {
                let stateContent = content.substring(contentStart, endIndex);

                // Remove <script> tags wrapper if present
                const scriptStart = stateContent.indexOf('<script>');
                if (scriptStart !== -1) {
                    const scriptEnd = stateContent.indexOf('</script>');
                    if (scriptEnd !== -1) {
                        stateContent = stateContent.substring(scriptStart + 8, scriptEnd);
                    }
                }

                try {
                    const state = JSON.parse(stateContent);

                    // Find Main Product Key
                    const productKey = Object.keys(state).find(k => k.startsWith('Product:') && state[k].productName);

                    if (productKey) {
                        const product = state[productKey];

                        // 1. Price
                        // Usually found in Price check, but let's look for known props or items
                        // Often items[0].sellers[0].commertialOffer.Price
                        if (product.items && Array.isArray(product.items) && product.items.length > 0) {
                            const itemRef = product.items[0];
                            const itemObj = state[itemRef.id];
                            if (itemObj && itemObj.sellers && itemObj.sellers.length > 0) {
                                const sellerRef = itemObj.sellers[0];
                                const sellerObj = state[sellerRef.id];
                                if (sellerObj && sellerObj.commertialOffer) {
                                    const offerRef = sellerObj.commertialOffer;
                                    const offerObj = state[offerRef.id];
                                    if (offerObj && offerObj.Price) {
                                        price = offerObj.Price;
                                    }
                                }
                            }
                        }

                        // 2. Specs via 'properties' (Normalized Refs)
                        if (product.properties && Array.isArray(product.properties)) {
                            product.properties.forEach((ref: any) => {
                                const propObj = state[ref.id];
                                if (propObj && propObj.name && propObj.values && propObj.values.json) {
                                    const val = propObj.values.json[0];
                                    if (val) specs[propObj.name] = val;
                                }
                            });
                        }

                        // 3. Specs via 'specificationGroups'
                        if (product.specificationGroups && Array.isArray(product.specificationGroups)) {
                            product.specificationGroups.forEach((groupRef: any) => {
                                const groupObj = state[groupRef.id];
                                if (groupObj && groupObj.specifications && Array.isArray(groupObj.specifications)) {
                                    groupObj.specifications.forEach((specRef: any) => {
                                        const specObj = state[specRef.id];
                                        if (specObj && specObj.name && specObj.values && specObj.values.json) {
                                            const val = specObj.values.json[0];
                                            if (val) specs[specObj.name] = val;
                                        }
                                    });
                                }
                            });
                        }
                    }
                } catch (e) {
                    console.error("Error parsing VTEX __STATE__", e);
                }
            }
        }

        // Fallback or override if not found above
        // --- 1. Price Extraction (Meta tags backup) ---
        if (!price) {
            const metaPrice = document.querySelector('meta[property="product:price:amount"]')?.getAttribute("content");
            if (metaPrice) {
                price = parseFloat(metaPrice);
            }
        }

        if (!price || isNaN(price)) {
            const vtexPrice = document.querySelector(".vtex-product-price-1-x-currencyContainer")?.textContent ?? "";
            if (vtexPrice) {
                const cleanString = vtexPrice.replace(/[^\d]/g, "");
                price = parseFloat(cleanString);
            }
        }

        if (!price || isNaN(price)) {
            const genericPrice = document.querySelector(".price")?.textContent ?? "";
            if (genericPrice) {
                const cleanString = genericPrice.replace(/[^\d]/g, "");
                price = parseFloat(cleanString);
            }
        }

        // --- 2. Technical Specs Extraction ---
        // Generic approach: look for tables or lists commonly used for specs
        // This attempts to capture key-value pairs from common layout structures

        // Strategy A: Look for standard tables
        Array.from(document.querySelectorAll("table tr")).forEach((el) => {
            const tds = el.querySelectorAll("td, th");
            if (tds.length >= 2) {
                const key = (tds[0].textContent ?? "").trim().replace(/:$/, "");
                const value = (tds[1].textContent ?? "").trim();
                if (key && value && key.length < 50 && value.length < 200) { // Safety checks
                    specs[key] = value;
                }
            }
        });

        // Strategy B: Definition lists (dl, dt, dd)
        Array.from(document.querySelectorAll("dl")).forEach((el) => {
            const dts = el.querySelectorAll("dt");
            const dds = el.querySelectorAll("dd");
            if (dts.length === dds.length) {
                Array.from(dts).forEach((dt, i) => {
                    const key = (dt.textContent ?? "").trim().replace(/:$/, "");
                    const value = (dds[i].textContent ?? "").trim();
                    if (key && value) {
                        specs[key] = value;
                    }
                });
            }
        });

        // --- 3. Warranty Extraction ---
        // Look for sections/tabs containing "Garantía" or "Warranty"
        // This is heuristic-based and might need refinement for specific sites

        // Strategy A: Check for headings or tabs with "Garantía"
        let warrantyText = "";
        const warrantyHeader = Array.from(document.querySelectorAll("h2, h3, h4, .tab-title, .accordion-title")).find((el) => {
            return (el.textContent ?? "").toLowerCase().includes("garantía");
        }) ?? null;

        if (warrantyHeader) {
            // Get content immediately following the header
            const nextElem = warrantyHeader.nextElementSibling;
            if (nextElem) {
                warrantyText = (nextElem.textContent ?? "").trim();
            } else {
                // Or parent's sibling or similar structure depending on standard layouts
                warrantyText = (warrantyHeader.parentElement?.textContent ?? "").replace(warrantyHeader.textContent ?? "", "").trim();
            }
        }

        if (warrantyText) {
            warranty = warrantyText.substring(0, 500); // Limit length
        }


        return {
            price: (price && !isNaN(price)) ? price : null,
            specs,
            warranty
        };

    } catch (error) {
        console.error(`Error fetching ${url}:`, error);
        return { price: null, specs: {}, warranty: null };
    }
}

async function runPriceSync() {
    const itemsRef = db.collection("pagina").doc("catalogo").collection("items");
    const snapshot = await itemsRef.where("external_url", "!=", null).get();

    if (snapshot.empty) {
        console.log("No items with external_url found.");
        return { success: true, message: "No items to sync." };
    }

    let updatedCount = 0;
    let errorCount = 0;
    const BATCH_SIZE = 5; // Process 5 items at a time to be safe
    const docs = snapshot.docs;

    console.log(`Found ${docs.length} items to sync. Processing in batches of ${BATCH_SIZE}...`);

    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
        const batchDocs = docs.slice(i, i + BATCH_SIZE);
        const batchPromises = batchDocs.map(async (doc) => {
            const moto = doc.data();
            const url = moto.external_url;

            if (!url) return;

            try {
                // Determine if this is a 'fichatecnica' path or a direct product page
                // The logical extraction is in fetchProductDetails
                const metadata = await fetchProductDetails(url);

                if (metadata.price !== null || Object.keys(metadata.specs).length > 0) {
                    const updateData: any = {
                        last_checked: FieldValue.serverTimestamp()
                    };

                    // Update Price if changed
                    if (metadata.price !== null && metadata.price !== moto.precio) {
                        console.log(`[${moto.referencia}] Price update: ${moto.precio} -> ${metadata.price}`);
                        updateData.precio = metadata.price;
                    }

                    // Update Specs - merge with existing if needed, currently overwriting for freshness
                    if (Object.keys(metadata.specs).length > 0) {
                        updateData.fichatecnica = metadata.specs;
                    }

                    // Update Warranty
                    if (metadata.warranty) {
                        updateData.garantia = metadata.warranty;
                    }

                    // Only write if there are changes (optimization) - checking keys other than last_checked
                    if (Object.keys(updateData).length > 1) {
                        await doc.ref.set(updateData, { merge: true });
                        updatedCount++;
                    }
                } else {
                    console.warn(`[${moto.referencia}] No useful data extracted from ${url}`);
                    // Don't count as error, just skipped update
                }
            } catch (err: any) {
                console.error(`[${moto.referencia}] Failed: ${err.message}`);
                errorCount++;
            }
        });

        // Wait for this batch to finish before starting the next
        await Promise.all(batchPromises);
        console.log(`Batch ${Math.floor(i / BATCH_SIZE) + 1} completed.`);
    }

    return { success: true, updated: updatedCount, errors: errorCount, scanned: snapshot.size };
}

// --- Cloud Functions Exports ---

// 1. Scheduled Function (Monthly: Day 1 at 3:00 AM)
// Timezone: America/Bogota ideally, but standard crontab is UTC usually in Firebase unless specified.
// Configuring for 'America/Bogota'
export const scheduledSync = onSchedule(
    {
        schedule: "0 3 1 * *",
        timeZone: "America/Bogota",
        memory: "1GiB",
        timeoutSeconds: 540,
        serviceAccount: "bot-panel-fn-scheduledsync@tiendalasmotos.iam.gserviceaccount.com",
    },
    async () => {
        console.log("Starting scheduled price sync...");
        const result = await runPriceSync();
        console.log("Scheduled sync finished:", result);
    }
);

// [NEW] Usury Rate Bot
export * from './usuryRateBot';

// [NEW] User Invitation Email
export * from './sendUserInvitation';

// 2. Manual HTTP Trigger
export const manualSyncBot = onRequest({ memory: "1GiB", timeoutSeconds: 540, serviceAccount: "bot-panel-fn-manualsyncbot@tiendalasmotos.iam.gserviceaccount.com", secrets: [cronSecret.name] }, async (req: Request, res: Response) => {
    // Security: read the runtime secret; fail closed if absent.
    const validationToken = process.env.CRON_SECRET_TOKEN;
    if (!validationToken) {
        console.error("CRON_SECRET_TOKEN is not defined.");
        res.status(500).send("Server Config Error");
        return;
    }

    let requestToken: string | undefined;

    if (req.headers.authorization) {
        const parts = req.headers.authorization.split(" ");
        if (parts.length === 2 && parts[0] === "Bearer") {
            requestToken = parts[1];
        }
    }

    // Trim clean
    if (requestToken) requestToken = requestToken.trim();

    if (requestToken !== validationToken) {
        console.warn(`Unauthorized sync attempt. Received token length: ${requestToken?.length}, Expected token length: ${validationToken?.length}`);
        res.status(403).send("Unauthorized: Invalid Token");
        return;
    }

    if (req.method !== "POST") {
        res.status(405).send("Method Not Allowed");
        return;
    }

    const { targetUrl } = req.body;

    console.log(`Starting manual price sync via HTTP (Authorized)... Target: ${targetUrl || "ALL"}`);

    try {
        if (targetUrl) {
            // Atomic Sync Mode
            const metadata = await fetchProductDetails(targetUrl);
            const itemsRef = db.collection("pagina").doc("catalogo").collection("items");
            const snapshot = await itemsRef.where("external_url", "==", targetUrl).get();

            let updatedCount = 0;

            if (!snapshot.empty) {
                const doc = snapshot.docs[0];
                const moto = doc.data();

                if (metadata.price !== null || Object.keys(metadata.specs).length > 0) {
                    const updateData: any = {
                        last_checked: FieldValue.serverTimestamp()
                    };

                    if (metadata.price !== null && metadata.price !== moto.precio) {
                        updateData.precio = metadata.price;
                    }
                    if (Object.keys(metadata.specs).length > 0) {
                        updateData.fichatecnica = metadata.specs;
                    }
                    if (metadata.warranty) {
                        updateData.garantia = metadata.warranty;
                    }

                    if (Object.keys(updateData).length > 1) {
                        await doc.ref.set(updateData, { merge: true });
                        updatedCount = 1;
                    }
                }
            }
            res.status(200).json({ success: true, updated: updatedCount, mode: "atomic" });

        } else {
            // Bulk Sync Mode (Legacy/Scheduled)
            const result = await runPriceSync();
            res.status(200).json(result);
        }

    } catch (error) {
        console.error("Manual sync failed:", error);
        res.status(500).send("Internal Server Error");
    }
});
