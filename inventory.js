const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function check(condition, message, status = 400) {
    if (!condition) throw Object.assign(new Error(message), { status });
}

function field(value, required = false, max = 160) {
    const text = typeof value === 'string' ? value.trim().normalize('NFC') : '';
    check(!required || text, 'Vui lòng điền đủ thông tin bắt buộc.');
    check(text.length <= max, 'Nội dung quá dài.');
    return text;
}

function today() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

async function write(file, data) {
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
        await fs.writeFile(temp, JSON.stringify(data, null, 2), { flag: 'wx', flush: true });
        await fs.rename(temp, file);
    } finally {
        await fs.rm(temp, { force: true }).catch(() => {});
    }
}

async function load(file) {
    const read = async name => JSON.parse((await fs.readFile(name, 'utf8')).replace(/^\uFEFF/, ''));
    try {
        const data = await read(file);
        check(data.version === 1 && Array.isArray(data.shelves) && Array.isArray(data.loans)
            && data.items.every((i, index) => i.id === index && Number.isInteger(i.qty) && i.qty >= 0)
            && data.loans.every(l => data.items[l.item] && Number.isInteger(l.qty) && l.qty >= 0),
            'Cấu trúc inventory.json không hợp lệ.');
        return data;
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    let legacy = [];
    try {
        legacy = await read(path.join(path.dirname(file), 'devices.json'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    const shelves = Array.from({ length: 7 }, (_, i) => 'Tủ ' + (i + 1));
    if (legacy.length) shelves.push('Chưa xếp kệ');
    const items = legacy.map((row, id) => ({
        ...row, id, uuid: row.id, qty: 1, location: 'Chưa xếp kệ', tags: row.tags || [],
        photo: row.image ? '/api/devices/' + row.id + '/image' : ''
    }));
    const data = { version: 1, revision: 0, items, loans: [], shelves };
    await write(file, data);
    return data;
}

function quantity(value) {
    const qty = Number(value);
    check(Number.isInteger(qty) && qty >= 1 && qty <= 999, 'Số lượng cần từ 1 đến 999.');
    return qty;
}

function createShelf(data, value) {
    const name = field(value, true, 100);
    check(!data.shelves.some(s => s.toLowerCase() === name.toLowerCase()), 'Kệ đã tồn tại.');
    data.shelves.push(name);
    return name;
}

function updateShelf(data, change) {
    const index = data.shelves.indexOf(change.shelf);
    check(index >= 0, 'Không tìm thấy kệ.');
    const items = data.items.filter(item => item.location === change.shelf);
    if (change.kind === 'shelf-update') {
        const name = field(change.name, true, 100);
        const position = Number(change.position) - 1;
        check(Number.isInteger(position) && position >= 0 && position < data.shelves.length,
            'Thứ tự kệ không hợp lệ.');
        check(!data.shelves.some((shelf, i) => i !== index && shelf.toLowerCase() === name.toLowerCase()),
            'Kệ đã tồn tại.');
        data.shelves.splice(index, 1);
        data.shelves.splice(position, 0, name);
        for (const item of items) item.location = name;
        return;
    }
    check(data.shelves.length > 1, 'Giữ ít nhất một kệ để nhập thiết bị.');
    if (items.length) {
        check(change.target !== change.shelf && data.shelves.includes(change.target),
            'Chọn một kệ khác để chuyển toàn bộ thiết bị trước khi xóa.');
        for (const item of items) item.location = change.target;
    }
    data.shelves.splice(index, 1);
}

function apply(data, change, hasPhoto) {
    const { kind, item, record } = change;
    const day = today();
    if (kind === 'shelf') return createShelf(data, change.shelf);
    if (kind === 'shelf-update' || kind === 'shelf-delete') return updateShelf(data, change);
    if (kind === 'add' || kind === 'edit') {
        const location = change.newShelf?.trim() ? createShelf(data, change.newShelf) : change.location;
        check(data.shelves.includes(location), 'Chọn kệ có sẵn hoặc tạo kệ mới.');
        const name = field(change.name, true);
        const tags = [...new Set(field(change.tags, false, 800).toLowerCase().split(/[#,\s]+/u).filter(Boolean))];
        check(tags.length <= 24 && tags.every(t => t.length <= 50), 'Tối đa 24 thẻ, mỗi thẻ 50 ký tự.');
        const fields = { report:field(change.report,false,500), serial:field(change.serial), name, tags, location, brand: field(change.brand), model: field(change.model) };
        if (kind === 'edit') {
            check(Number.isInteger(item) && data.items[item], 'Không tìm thấy thiết bị.');
            if (change.qty !== undefined) {
                const qty=Number(change.qty);
                const held=data.loans.reduce((n,l)=>n+(l.item===item?l.qty:0),0);
                check(/^\d+$/.test(String(change.qty)) && Number.isInteger(qty) && qty<=999,'Số lượng cần từ 0 đến 999.');
                check(qty>=held,'Đang cho mượn '+held+' thiết bị. Tổng số không thể thấp hơn '+held+'.');
                fields.qty=qty;
            }
            Object.assign(data.items[item], fields);
            return;
        }
        const uuid = randomUUID();
        data.items.push({
            ...fields, id: data.items.length, uuid, qty: quantity(change.qty),
            created_at: new Date().toISOString(),
            photo: hasPhoto ? '/api/devices/' + uuid + '/image' : ''
        });
        return;
    }
    const qty = quantity(change.qty ?? 1);
    if (kind === 'borrow') {
        check(Number.isInteger(item) && data.items[item], 'Không tìm thấy thiết bị.');
        const held = data.loans.reduce((n, l) => n + (l.item === item ? l.qty : 0), 0);
        check(held + qty <= data.items[item].qty, 'Trong kho không còn đủ số lượng.');
        const due = field(change.due);
        if (due) {
            const time = Date.parse(due);
            check(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === due && due >= day,
                'Hạn trả không hợp lệ.');
        }
        const loan = { item, who: field(change.who, true), start: day, due, qty, total: qty, returns: [] };
        for (const key of ['contact', 'student', 'purpose', 'condition', 'kit', 'staff', 'note']) {
            loan[key] = field(change[key], false, 500);
        }
        data.loans.push(loan);
        return;
    }
    check(kind === 'return', 'Thao tác không hợp lệ.');
    const loan = data.loans[record];
    check(Number.isInteger(record) && loan && loan.item === item, 'Không tìm thấy phiếu.');
    check(qty <= loan.qty, 'Số lượng trả vượt quá số đang mượn.');
    loan.qty -= qty;
    loan.returns.push({ qty, day, note: field(change.note, false, 500) });
}

module.exports = { load, write, apply, check };
