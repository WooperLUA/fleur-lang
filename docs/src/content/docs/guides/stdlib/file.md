---
title: File Module
description: Reference for the fleur file module.
---

File system operations.

## Methods

| Member                            | Return Type          | Description                                                                                                       |
|:----------------------------------|:---------------------|:------------------------------------------------------------------------------------------------------------------|
| `read(path, encoding?)`           | `String` or `Array`  | Reads the bytes of the file as the `encoding` *(defaults to utf-8)* format at `path`.                             |
| `write(path, bytes, encoding?)`   | `Null`               | Writes `bytes` as the `encoding` *(defaults to utf-8)* format to the file at `path`. Overwrites existing content. |
| `append(path, bytes, encoding?)`  | `Null`               | Appends `bytes` as the `encoding` *(defaults to utf-8)* format to the end of the file at `path`.                  |
| `exists(path)`                    | `Boolean`            | Returns `true` if a file or directory exists at `path`.                                                           |
| `is(path)`                        | `Boolean`            | Returns `true` if `path` is an existing file *(returns `false` for directories)*.                                 |
| `remove(path)`                    | `Null`               | Deletes the file at `path`.                                                                                       |
| `copy(old_path, new_path)`        | `Null`               | Copies the file at `old_path` to `new_path`, overwriting the destination file if it exists.                       |
| `join_path(...parts)`             | `String`             | Joins multiple path segments into a single path string *(same as dir::join_path)*.                                |
| `rename(old_path, new_path) `     | `Null`               | Renames the file at `old_path` to `new_path`.                                                                     |

### Examples

```flr
const config_path = "config.json";
if file::exists(config_path) {
    const data: String = file::read(config_path); // defaults to utf-8 (the content of the file)
    io::print(data);
}

const image_path = "image.png";
if file::exists(image_path) {
    const data: Array = file::read(image_path, "bytes"); // "bytes" returns an array of bytes
    io::print(data); 
}

const text_path = "file.txt";
if file::exists(text_path) {
    const data: Array = file::read(text_path, encoding.base64; // if the encoding is anything other than bytes use the encoding's properties
    io::print(data); 
}
```

